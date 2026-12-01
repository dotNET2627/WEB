import Image from "next/image";

export function ProviderIcon({ provider }: { provider: "google" | "microsoft" }) {
  return provider === "google" ? <Image src="/images/google-g.svg" width={18} height={18} alt="" aria-hidden="true" /> : (
    <span aria-hidden="true" className="grid size-[18px] grid-cols-2 grid-rows-2 gap-px">
      <span className="bg-[#f25022]" /><span className="bg-[#7fba00]" />
      <span className="bg-[#00a4ef]" /><span className="bg-[#ffb900]" />
    </span>
  );
}
