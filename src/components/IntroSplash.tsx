import { useEffect, useState } from "react";

/** Abertura institucional VD AMS — curta, cinematográfica e sem bloquear a operação. */
export function IntroSplash() {
  const [visivel, setVisivel] = useState(true);

  useEffect(() => {
    const reduzir = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const timer = window.setTimeout(() => setVisivel(false), reduzir ? 450 : 4300);
    return () => window.clearTimeout(timer);
  }, []);

  if (!visivel) return null;

  return (
    <div className="vd-cinematic-intro" aria-hidden="true">
      <style>{`
        .vd-cinematic-intro {
          position: fixed; inset: 0; z-index: 99999; display: grid; place-items: center;
          overflow: hidden; color: #fff; background: #071a36;
          animation: vd-intro-exit 900ms cubic-bezier(.76,0,.24,1) 3.35s both;
        }
        .vd-cinematic-intro::before {
          content: ""; position: absolute; inset: -35%;
          background:
            radial-gradient(ellipse at 50% 48%, rgba(39,105,181,.32), transparent 43%),
            linear-gradient(115deg, transparent 35%, rgba(117,173,230,.08) 50%, transparent 65%);
          transform: rotate(-8deg); animation: vd-intro-light 3.4s ease both;
        }
        .vd-cinematic-intro::after {
          content: ""; position: absolute; inset: 0; opacity: .16;
          background-image: linear-gradient(rgba(255,255,255,.08) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.08) 1px, transparent 1px);
          background-size: 72px 72px; mask-image: radial-gradient(ellipse at center, #000, transparent 75%);
        }
        .vd-cinematic-mark { position: relative; z-index: 1; display: flex; flex-direction: column; align-items: center; gap: 13px; }
        .vd-cinematic-logo { width: min(310px, 68vw); height: auto; opacity: 0; transform: translateY(34px) scale(.96); filter: blur(8px); animation: vd-intro-logo 1.15s cubic-bezier(.16,1,.3,1) .28s forwards; }
        .vd-cinematic-line { width: 0; height: 1px; background: linear-gradient(90deg, transparent, #79b7f4, transparent); animation: vd-intro-line 1s ease 1.2s forwards; }
        .vd-cinematic-caption { color: rgba(220,235,252,.68); font: 600 10px/1 Inter, sans-serif; letter-spacing: .42em; opacity: 0; transform: translateY(10px); animation: vd-intro-caption .8s ease 1.45s forwards; }
        .vd-cinematic-orbit { position: absolute; width: min(440px, 88vw); aspect-ratio: 1; border: 1px solid rgba(119,177,235,.12); border-radius: 50%; animation: vd-intro-orbit 3.2s ease both; }
        .vd-cinematic-orbit::before,.vd-cinematic-orbit::after { content: ""; position: absolute; inset: 12%; border: 1px solid rgba(119,177,235,.09); border-radius: 50%; }
        .vd-cinematic-orbit::after { inset: 25%; }
        @keyframes vd-intro-logo { to { opacity: 1; transform: translateY(0) scale(1); filter: blur(0); } }
        @keyframes vd-intro-line { to { width: min(250px, 56vw); } }
        @keyframes vd-intro-caption { to { opacity: 1; transform: translateY(0); } }
        @keyframes vd-intro-light { 0% { transform: translateX(-24%) rotate(-8deg); opacity: 0; } 45% { opacity: 1; } 100% { transform: translateX(24%) rotate(-8deg); opacity: .6; } }
        @keyframes vd-intro-orbit { 0% { transform: scale(.78); opacity: 0; } 35% { opacity: 1; } 100% { transform: scale(1.12); opacity: .45; } }
        @keyframes vd-intro-exit { to { opacity: 0; visibility: hidden; } }
        @media (prefers-reduced-motion: reduce) { .vd-cinematic-intro,.vd-cinematic-intro * { animation-duration: .01ms !important; animation-delay: 0ms !important; } }
      `}</style>
      <div className="vd-cinematic-orbit" />
      <div className="vd-cinematic-mark">
        <img className="vd-cinematic-logo" src="/vd-ams-header-light.svg" alt="" />
        <span className="vd-cinematic-line" />
        <span className="vd-cinematic-caption">GESTÃO INTELIGENTE DE ESTOQUE</span>
      </div>
    </div>
  );
}
