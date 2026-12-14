import { useEffect, useRef } from "react";
import { particleGather } from "@/lib/particleGather";

/** 粒の数の上限と下限。画面の幅に合わせて少なくし、古いスマホでも重くならないようにする。 */
const MAX_COUNT = 60;
const MIN_COUNT = 28;
const countFor = (width: number) =>
  Math.min(MAX_COUNT, Math.max(MIN_COUNT, Math.round(width / 14)));

/** 粒の場所（0〜1）と動き。並びが毎回同じになるよう、番号から決める。 */
const seeds = Array.from({ length: MAX_COUNT }, (_, index) => {
  const part = (factor: number) => (index * factor) % 1;
  return {
    x: part(0.754877),
    y: part(0.569841),
    radius: 0.5 + part(0.323607) * 1.5,
    driftX: (part(0.414214) - 0.5) * 0.008,
    driftY: (part(0.732051) - 0.5) * 0.008,
    phase: part(0.236068) * Math.PI * 2,
    twinkle: 0.6 + part(0.645751) * 1.8,
    angle: index * 2.39996,
    ring: 6 + part(0.161803) * 70,
  };
});

const wrap = (value: number) => ((value % 1) + 1) % 1;

/** 暗い背景に、白い小さな光の粒が漂ってまたたく。「視差効果を減らす」が有効なら、止めて描くだけ。 */
export function Particles() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let gather = 0;
    let frame = 0;

    const draw = (time: number) => {
      const { clientWidth: width, clientHeight: height } = canvas;
      const seconds = reduced ? 0 : time / 1000;
      gather += ((reduced ? 0 : particleGather.value) - gather) * 0.05;
      context.clearRect(0, 0, width, height);
      context.fillStyle = "#ffffff";
      for (const seed of seeds.slice(0, countFor(width))) {
        const x = wrap(seed.x + seed.driftX * seconds) * width;
        const y = wrap(seed.y + seed.driftY * seconds) * height;
        const spin = seed.angle + seconds * 0.6;
        const targetX = width / 2 + Math.cos(spin) * seed.ring;
        const targetY = height / 2 + Math.sin(spin) * seed.ring;
        const alpha = 0.45 + 0.4 * Math.sin(seed.phase + seconds * seed.twinkle);
        const px = x + (targetX - x) * gather;
        const py = y + (targetY - y) * gather;
        // ぼかしは重いので使わず、薄い大きな円を重ねて光って見せる。
        context.globalAlpha = alpha * 0.15;
        context.beginPath();
        context.arc(px, py, seed.radius * 3, 0, Math.PI * 2);
        context.fill();
        context.globalAlpha = alpha;
        context.beginPath();
        context.arc(px, py, seed.radius, 0, Math.PI * 2);
        context.fill();
      }
      if (!reduced) frame = requestAnimationFrame(draw);
    };

    const resize = () => {
      const scale = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = canvas.clientWidth * scale;
      canvas.height = canvas.clientHeight * scale;
      context.setTransform(scale, 0, 0, scale, 0, 0);
      if (reduced) draw(0);
    };

    resize();
    window.addEventListener("resize", resize);
    if (!reduced) frame = requestAnimationFrame(draw);
    return () => {
      window.removeEventListener("resize", resize);
      cancelAnimationFrame(frame);
    };
  }, []);

  return <canvas ref={ref} className="pointer-events-none fixed inset-0 h-full w-full" />;
}
