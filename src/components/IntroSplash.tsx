import { useEffect, useState } from "react";

/**
 * Abertura institucional exibida uma vez a cada carregamento completo do site.
 * A animação é independente da navegação interna e não bloqueia interações
 * depois de concluída.
 */
export function IntroSplash() {
  const [visivel, setVisivel] = useState(true);

  useEffect(() => {
    const reduzirMovimento = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const duracao = reduzirMovimento ? 900 : 5000;
    const timer = window.setTimeout(() => setVisivel(false), duracao);

    return () => window.clearTimeout(timer);
  }, []);

  if (!visivel) return null;

  return (
    <div className="vd-intro-splash" aria-label="VD AMS ROCCO" role="presentation">
      <style>{`
        .vd-intro-splash {
          position: fixed;
          inset: 0;
          z-index: 99999;
          display: grid;
          place-items: center;
          overflow: hidden;
          background: #fff;
          animation: vd-intro-background-out 5s linear forwards;
        }

        .vd-intro-wordmark {
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          color: #293754;
          opacity: 0;
          animation: vd-intro-wordmark 5s cubic-bezier(.22,.61,.36,1) forwards;
          will-change: opacity;
          user-select: none;
        }

        .vd-intro-wordmark-main {
          font-family: Arial, Helvetica, sans-serif;
          font-size: clamp(23px, 2vw, 32px);
          font-weight: 800;
          line-height: 1;
          letter-spacing: -0.045em;
        }

        .vd-intro-wordmark-sub {
          margin-top: 3px;
          color: #a2a7b2;
          font-family: Arial, Helvetica, sans-serif;
          font-size: clamp(8px, .58vw, 10px);
          font-weight: 400;
          line-height: 1;
          letter-spacing: .01em;
        }

        @keyframes vd-intro-wordmark {
          0%, 6% { opacity: 0; }
          14% { opacity: 1; }
          79% { opacity: 1; }
          100% { opacity: 0; }
        }

        @keyframes vd-intro-background-out {
          0%, 79% { opacity: 1; }
          100% { opacity: 0; }
        }

        @media (prefers-reduced-motion: reduce) {
          .vd-intro-splash,
          .vd-intro-wordmark {
            animation: none;
          }
          .vd-intro-wordmark {
            opacity: 1;
          }
        }
      `}</style>
      <div className="vd-intro-wordmark" aria-hidden="true">
        <span className="vd-intro-wordmark-main">VD AMS</span>
        <span className="vd-intro-wordmark-sub">ROCCO</span>
      </div>
    </div>
  );
}
