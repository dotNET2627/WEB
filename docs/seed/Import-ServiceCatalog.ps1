[CmdletBinding()]
param(
    [uri] $ApiBaseUrl = 'http://localhost:5260',
    [pscredential] $Credential,
    [switch] $Apply,
    [switch] $Activate
)

Set-StrictMode -Version 2.0
$ErrorActionPreference = 'Stop'

$catalogPath = Join-Path $PSScriptRoot 'dental-service-catalog.json'
$catalog = Get-Content -LiteralPath $catalogPath -Raw -Encoding UTF8 | ConvertFrom-Json
$categoriesByKey = @{}
$categoryNames = @{}
foreach ($category in $catalog.categories) {
    if ([string]::IsNullOrWhiteSpace($category.key) -or
        [string]::IsNullOrWhiteSpace($category.name) -or $category.name.Length -gt 150 -or
        $categoriesByKey.ContainsKey($category.key) -or $categoryNames.ContainsKey($category.name)) {
        throw "Invalid or duplicate category: $($category.key)"
    }
    $categoriesByKey[$category.key] = $category
    $categoryNames[$category.name] = $true
}

$serviceCodes = @{}
foreach ($service in $catalog.services) {
    $code = $service.code
    if ($code -cnotmatch '^REF-KIM-[A-Z0-9-]+$' -or $code.Length -gt 50 -or
        $serviceCodes.ContainsKey($code) -or !$categoriesByKey.ContainsKey($service.categoryKey) -or
        [string]::IsNullOrWhiteSpace($service.name) -or $service.name.Length -gt 255 -or
        [string]::IsNullOrWhiteSpace($service.unit) -or
        $service.unitPrice -isnot [ValueType] -or $service.unitPrice -lt 0 -or
        $service.unitPrice -ne [Math]::Truncate($service.unitPrice)) {
        throw "Invalid or duplicate service: $code"
    }
    $serviceCodes[$code] = $true
}

if (!$Apply) {
    Write-Host "Preview: $($catalog.categories.Count) categories, $($catalog.services.Count) services ($($catalog.source.currency))."
    Write-Host "Source: $($catalog.source.url)"
    $catalog.services | Format-Table -AutoSize code, name, unitPrice, unit
    return
}

if (!$ApiBaseUrl.IsAbsoluteUri -or $ApiBaseUrl.Scheme -notin @('http', 'https') -or
    $ApiBaseUrl.UserInfo -or $ApiBaseUrl.Query -or $ApiBaseUrl.Fragment) {
    throw 'Use the API base URL without credentials, query string, or fragment.'
}
if ($ApiBaseUrl.Scheme -eq 'http' -and !$ApiBaseUrl.IsLoopback) {
    throw 'Use HTTPS to send credentials to a remote API.'
}
if (!$Credential) {
    $Credential = Get-Credential -Message 'DentalManagement account with settings.manage permission'
    if (!$Credential) { throw 'Credentials are required to import the catalog.' }
}

$apiUrl = $ApiBaseUrl.AbsoluteUri.TrimEnd('/') + '/api/v1'
$session = New-Object Microsoft.PowerShell.Commands.WebRequestSession
$headers = @{}

function Invoke-CatalogApi {
    param([string] $Method, [string] $Path, [hashtable] $Data)
    $request = @{
        Uri = $apiUrl + $Path
        Method = $Method
        Headers = $headers
        WebSession = $session
        TimeoutSec = 30
        MaximumRedirection = 0
        UseBasicParsing = $true
    }
    if ($null -ne $Data) {
        $request.ContentType = 'application/json; charset=utf-8'
        $request.Body = [Text.Encoding]::UTF8.GetBytes(($Data | ConvertTo-Json -Compress))
    }
    Invoke-RestMethod @request
}

$loggedIn = $false
try {
    $login = Invoke-CatalogApi -Method Post -Path '/auth/login' -Data @{
        email = $Credential.UserName
        password = $Credential.GetNetworkCredential().Password
        rememberMe = $false
    }
    if ([string]::IsNullOrWhiteSpace($login.accessToken)) { throw 'Login did not return an access token.' }
    $loggedIn = $true
    $headers.Authorization = 'Bearer ' + $login.accessToken

    $categoryIds = @{}
    $existingCategories = (Invoke-CatalogApi -Method Get -Path '/services/categories').data
    foreach ($existing in $existingCategories) {
        $categoryIds[$existing.name.Trim()] = $existing.id
    }

    $existingCodes = @{}
    $page = 1
    do {
        $result = (Invoke-CatalogApi -Method Get -Path "/services/?search=REF-KIM-&page=$page&pageSize=50").data
        foreach ($existing in $result.items) {
            $existingCodes[$existing.code] = $true
        }
        $page++
    } while (($result.page * $result.pageSize) -lt $result.totalCount)

    $createdCategories = 0
    foreach ($category in $catalog.categories) {
        if ($categoryIds.ContainsKey($category.name)) { continue }
        $categoryIds[$category.name] = (Invoke-CatalogApi -Method Post -Path '/services/categories' -Data @{
            name = $category.name
            description = $category.description
        }).data
        $createdCategories++
    }

    $reference = "Reference price (VND): $($catalog.source.name), $($catalog.source.accessedOn). $($catalog.source.url)"
    $createdServices = 0
    foreach ($service in $catalog.services) {
        if ($existingCodes.ContainsKey($service.code)) { continue }
        $categoryName = $categoriesByKey[$service.categoryKey].name
        Write-Host "Importing $($service.code)"
        Invoke-CatalogApi -Method Post -Path '/services/' -Data @{
            code = $service.code
            name = $service.name
            categoryId = $categoryIds[$categoryName]
            unitPrice = $service.unitPrice
            unit = $service.unit
            description = $reference
            isActive = $Activate.IsPresent
        } | Out-Null
        $createdServices++
    }

    [pscustomobject] @{
        ApiBaseUrl = $ApiBaseUrl.AbsoluteUri
        CreatedCategories = $createdCategories
        CreatedServices = $createdServices
        SkippedExistingServices = $catalog.services.Count - $createdServices
        ActivateNewServices = $Activate.IsPresent
    }
}
finally {
    if ($loggedIn) {
        try {
            Invoke-CatalogApi -Method Post -Path '/auth/revoke-token' | Out-Null
        } catch {
            Write-Warning 'Unable to revoke the import session.'
        }
    }
}
