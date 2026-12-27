"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "../_components/ui";
import { useI18n } from "../_components/i18n";

type Detector = {
  detect(source: HTMLVideoElement): Promise<{ rawValue: string }[]>;
};
export function JoinScanner({
  onCode,
  onClose,
}: {
  onCode: (code: string) => void;
  onClose: () => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const { locale } = useI18n();
  const zh = locale === "zh-CN";
  const [error, setError] = useState("");
  useEffect(() => {
    let disposed = false,
      stream: MediaStream | undefined,
      timer: ReturnType<typeof setTimeout>;
    const scan = async (detector: Detector) => {
      if (disposed || !video.current) return;
      try {
        const results = await detector.detect(video.current);
        if (disposed) return;
        for (const result of results) {
          try {
            const url = new URL(result.rawValue, location.origin);
            // Classroom QR is an entry credential, never permission to navigate arbitrary sites.
            if (url.origin !== location.origin || url.pathname !== "/student")
              continue;
            const code =
              url.searchParams.get("join") ?? url.searchParams.get("token");
            if (code) {
              onCode(code);
              return;
            }
          } catch {
            /* Keep scanning non-classroom QR codes. */
          }
        }
      } catch {
        /* Camera may still be warming up. */
      }
      timer = setTimeout(() => void scan(detector), 250);
    };
    const start = async () => {
      try {
        const Constructor = (
          window as unknown as {
            BarcodeDetector?: new (options: { formats: string[] }) => Detector;
          }
        ).BarcodeDetector;
        if (!Constructor) throw new Error("unsupported");
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" } },
          audio: false,
        });
        if (disposed) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        if (video.current) {
          video.current.srcObject = stream;
          await video.current.play();
        }
        void scan(new Constructor({ formats: ["qr_code"] }));
      } catch {
        if (!disposed)
          setError(
            zh
              ? "此浏览器无法使用扫码相机。请使用手机相机扫描老师的二维码，或选择访问码加入。"
              : "Camera scanning is unavailable. Scan with your phone camera, or join with an access code.",
          );
      }
    };
    void start();
    return () => {
      disposed = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, [onCode, zh]);
  return (
    <div>
      <h2 id="student-current-task-heading">
        {zh ? "扫码进入" : "Scan to join"}
      </h2>
      <p>
        {error ||
          (zh
            ? "将老师的课堂二维码放入相机画面。"
            : "Point the camera at the classroom QR code.")}
      </p>
      {!error ? (
        <video
          ref={video}
          playsInline
          muted
          style={{ width: "100%", maxHeight: 320 }}
        />
      ) : null}
      <Button variant="secondary" onClick={onClose}>
        {zh ? "关闭" : "Close"}
      </Button>
    </div>
  );
}
