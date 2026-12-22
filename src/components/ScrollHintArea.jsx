import { useCallback, useEffect, useRef, useState } from "react";

// Folga para não mostrar o aviso por causa de poucos pixels
const END_TOLERANCE = 24;

// Área que rola com barra grossa sempre visível e o aviso "Role para ver mais"
// enquanto houver conteúdo escondido embaixo. Tocar no aviso também desce.
function ScrollHintArea({ className = "", children }) {
  const areaRef = useRef(null);
  const contentRef = useRef(null);
  const [hasMore, setHasMore] = useState(false);

  const measure = useCallback(() => {
    const area = areaRef.current;
    if (!area) return;
    setHasMore(area.scrollHeight - area.clientHeight - area.scrollTop > END_TOLERANCE);
  }, []);

  // Mede de novo quando a tela ou a lista muda de tamanho (item removido, "Ver todos")
  useEffect(() => {
    measure();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", measure);
      return () => window.removeEventListener("resize", measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(areaRef.current);
    observer.observe(contentRef.current);
    return () => observer.disconnect();
  }, [measure]);

  const scrollDown = () => {
    const area = areaRef.current;
    area?.scrollBy({ top: area.clientHeight * 0.7, behavior: "smooth" });
  };

  return (
    <section className={`relative overflow-hidden ${className}`}>
      <div
        ref={areaRef}
        onScroll={measure}
        className="h-full overflow-y-auto p-[1.2vh] [&::-webkit-scrollbar]:w-4 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-secondary [&::-webkit-scrollbar-track]:bg-secondary/10"
      >
        <div ref={contentRef}>{children}</div>
      </div>
      {hasMore && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 flex justify-center bg-gradient-to-t from-white via-white/90 to-transparent pb-[1vh] pt-[5vh]">
          <button
            type="button"
            data-allow-repeat
            onClick={scrollDown}
            className="pointer-events-auto flex items-center gap-3 rounded-full bg-gold px-8 py-[1vh] text-[clamp(1.3rem,2.4vh,2.1rem)] font-black text-primary shadow-xl active:scale-[0.98]"
          >
            <span className="animate-bounce" aria-hidden="true">
              ↓
            </span>
            Role para ver mais
            <span className="animate-bounce" aria-hidden="true">
              ↓
            </span>
          </button>
        </div>
      )}
    </section>
  );
}

export default ScrollHintArea;
