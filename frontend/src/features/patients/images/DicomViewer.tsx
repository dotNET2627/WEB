"use client";

import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { apiClient } from "@/lib/api-client";
import { readNativeDicom, type NativeDicom } from "@/lib/dicom";
import type { MedicalImage } from "@/types/patient";

export function DicomViewer({ image, transform }: { image: MedicalImage; transform: CSSProperties }) {
  const [result, setResult] = useState<{ data: NativeDicom } | { error: string }>();
  useEffect(() => {
    const controller = new AbortController();
    apiClient.getBlob(image.url, { signal: controller.signal })
      .then((blob) => blob.arrayBuffer())
      .then((buffer) => {
        if (!controller.signal.aborted) setResult({ data: readNativeDicom(buffer) });
      }).catch((error: Error) => {
        if (!controller.signal.aborted) setResult({ error: error.message });
      });
    return () => controller.abort();
  }, [image.url]);

  if (!result) return <p role="status" className="m-auto p-6">Đang tải phim DICOM…</p>;
  if ("error" in result) return <p role="alert" className="m-auto max-w-lg p-6 text-center text-amber-200">{result.error}</p>;
  return <DicomFrames data={result.data} title={image.title} transform={transform} />;
}

const control = "rounded border border-slate-600 bg-slate-900 px-2 py-1.5 text-white focus-visible:outline-2 focus-visible:outline-teal-300";

function DicomFrames({ data, title, transform }: { data: NativeDicom; title: string; transform: CSSProperties }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [frame, setFrame] = useState(0);
  const [window, setWindow] = useState(data.defaultWindow);
  const [centerInput, setCenterInput] = useState(String(data.defaultWindow.center));
  const [widthInput, setWidthInput] = useState(String(data.defaultWindow.width));
  const minWidth = data.windowFunction === "LINEAR" ? 1 : Number.EPSILON;

  useEffect(() => {
    const context = canvas.current?.getContext("2d");
    if (!context) return;
    const image = context.createImageData(data.columns, data.rows);
    data.renderFrame(frame, window, image.data);
    context.putImageData(image, 0, 0);
  }, [data, frame, window]);

  function applyWindow(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const center = Number(centerInput);
    const width = Number(widthInput);
    if (!Number.isFinite(center) || !Number.isFinite(width) || width < minWidth) return;
    setWindow({ center, width });
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="grid min-h-0 flex-1 overflow-auto p-4 [place-items:safe_center]">
        <canvas
          ref={canvas}
          width={data.columns}
          height={data.rows}
          role="img"
          aria-label={`Phim DICOM ${title}, ảnh ${frame + 1} trên ${data.frames}`}
          className="h-auto max-w-full bg-black"
          style={{ ...transform, aspectRatio: data.aspectRatio, width: `min(100%, ${65 * data.aspectRatio}vh)` }}
        />
      </div>
      <div className="flex flex-wrap items-end gap-3 border-t border-slate-700 bg-slate-950 p-3 text-sm">
        {data.frames > 1 && (
          <label className="flex flex-col gap-1">
            <span>Khung ảnh {frame + 1}/{data.frames}</span>
            <input type="range" min={0} max={data.frames - 1} aria-label="Khung ảnh DICOM" value={frame}
              onChange={(event) => setFrame(Number(event.target.value))} />
          </label>
        )}
        <form className="flex flex-wrap items-end gap-2" onSubmit={applyWindow}>
          <label className="flex flex-col gap-1">
            <span>Tâm cửa sổ</span>
            <input type="number" step="any" required className={`w-28 ${control}`} value={centerInput} onChange={(event) => setCenterInput(event.target.value)} />
          </label>
          <label className="flex flex-col gap-1">
            <span>Độ rộng cửa sổ</span>
            <input type="number" step="any" min={minWidth} required className={`w-28 ${control}`} value={widthInput} onChange={(event) => setWidthInput(event.target.value)} />
          </label>
          <button type="submit" className={control}>Áp dụng</button>
          <button type="button" className={control} onClick={() => {
            setWindow(data.defaultWindow);
            setCenterInput(String(data.defaultWindow.center));
            setWidthInput(String(data.defaultWindow.width));
          }}>Cửa sổ mặc định</button>
        </form>
      </div>
    </div>
  );
}
