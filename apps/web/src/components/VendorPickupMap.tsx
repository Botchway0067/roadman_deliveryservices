"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Store } from "lucide-react";
import { fitMapView, tilesForView, toScreen, type LatLng } from "@/lib/tracking-geo";

export function VendorPickupMap({
  point,
  label = "Store pickup pin",
}: {
  point: LatLng | null;
  label?: string;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });

  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;
    const update = () => {
      const rect = element.getBoundingClientRect();
      setSize({ width: Math.round(rect.width), height: Math.round(rect.height) });
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const view = useMemo(() => {
    if (!point || size.width <= 0 || size.height <= 0) return null;
    return fitMapView([point], size.width, size.height, 54, 15, 15);
  }, [point, size.width, size.height]);
  const tiles = useMemo(
    () => (view ? tilesForView(view, size.width, size.height) : []),
    [view, size.width, size.height],
  );
  const screen = view && point ? toScreen(point, view, size.width, size.height) : null;

  return (
    <div ref={containerRef} className="vendor-pickup-map tracking-map" role="group" aria-label={`Map preview: ${label}`}>
      {view && screen ? (
        <>
          {tiles.map((tile) => (
            // eslint-disable-next-line @next/next/no-img-element -- Map tiles are remote raster images.
            <img
              key={tile.key}
              src={tile.url}
              alt=""
              draggable={false}
              className="tracking-map-tile"
              style={{ left: tile.left, top: tile.top }}
            />
          ))}
          <span className="vendor-pickup-map-shade" aria-hidden="true" />
          <span className="vendor-pickup-map-marker" style={{ left: screen.x, top: screen.y }}>
            <span className="vendor-pickup-map-ping" aria-hidden="true" />
            <Store size={16} strokeWidth={2.4} aria-hidden="true" />
          </span>
          <span className="vendor-pickup-map-label">{label}</span>
          <a
            className="vendor-pickup-map-attr"
            href="https://www.openstreetmap.org/copyright"
            target="_blank"
            rel="noreferrer"
          >
            © OpenStreetMap
          </a>
        </>
      ) : (
        <div className="vendor-pickup-map-empty">
          Add pickup coordinates to preview the pin riders will navigate to.
        </div>
      )}
    </div>
  );
}
