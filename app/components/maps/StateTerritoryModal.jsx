"use client";

import { geoAlbersUsa, geoPath } from "d3-geo";
import { useEffect, useMemo, useState } from "react";
import { feature } from "topojson-client";

import {
  TERRITORIES_BY_STATE,
  USPS_TO_FIPS,
  buildTerritoryIndex,
  cleanCountyName,
  getCountyId,
  getCountyName,
  getCountyStateFips,
  loadJson,
  territoryColor,
} from "./territories";

function topoToFeaturesAuto(topo, preferContains) {
  const names = Object.keys(topo.objects || {});
  const chosen =
    names.find((n) =>
      n.toLowerCase().includes(String(preferContains).toLowerCase()),
    ) || names[0];

  const fc = feature(topo, topo.objects[chosen]);
  return fc.features || [];
}

export default function StateTerritoryModal({ stateCode, isOpen, onClose }) {
  const [counties, setCounties] = useState([]);
  const [isAnimating, setIsAnimating] = useState(false);

  const width = 900;
  const height = 650;

  const territoryIndex = useMemo(
    () => buildTerritoryIndex(TERRITORIES_BY_STATE),
    [],
  );

  useEffect(() => {
    if (isOpen) {
      setIsAnimating(true);
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }

    return () => {
      document.body.style.overflow = "";
    };
  }, [isOpen]);

  useEffect(() => {
    if (!stateCode) return;

    (async () => {
      const countiesTopo = await loadJson("/maps/us-counties.topo.json");
      const allCounties = topoToFeaturesAuto(countiesTopo, "count");

      const stateFips = String(USPS_TO_FIPS[stateCode]).padStart(2, "0");
      const filtered = allCounties.filter(
        (c) => String(getCountyStateFips(c)).padStart(2, "0") === stateFips,
      );

      setCounties(filtered);
    })().catch(console.error);
  }, [stateCode]);

  // ESC key to close
  useEffect(() => {
    const handleEsc = (e) => {
      if (e.key === "Escape" && isOpen) {
        handleClose();
      }
    };

    window.addEventListener("keydown", handleEsc);
    return () => window.removeEventListener("keydown", handleEsc);
  }, [isOpen]);

  const projection = useMemo(() => {
    if (!counties.length) return null;

    return geoAlbersUsa().fitSize([width, height], {
      type: "FeatureCollection",
      features: counties,
    });
  }, [counties, width, height]);

  const path = useMemo(
    () => (projection ? geoPath(projection) : null),
    [projection],
  );

  const getTerritoryForCounty = (countyFeature) => {
    const stateFips = getCountyStateFips(countyFeature);
    if (!stateFips) return null;

    const m = territoryIndex.get(String(stateFips).padStart(2, "0"));
    if (!m) return null;

    const name = cleanCountyName(getCountyName(countyFeature)).toLowerCase();
    return m.get(name) || null;
  };

  const handleClose = () => {
    setIsAnimating(false);
    setTimeout(() => {
      onClose();
    }, 200);
  };

  if (!isOpen && !isAnimating) return null;

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center p-4 transition-all duration-300 ${
        isAnimating && isOpen ? "opacity-100" : "opacity-0 pointer-events-none"
      }`}
    >
      {/* Backdrop with glassmorphism */}
      <div
        className="absolute inset-0 bg-slate-900/60 backdrop-blur-md"
        onClick={handleClose}
      />

      {/* Modal Container */}
      <div
        className={`relative w-full max-w-7xl max-h-[90vh] bg-white rounded-2xl shadow-2xl overflow-hidden transition-all duration-300 ${
          isAnimating && isOpen
            ? "scale-100 translate-y-0"
            : "scale-95 translate-y-4"
        }`}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 bg-linear-to-r from-slate-50 to-white px-6 py-4">
          <div>
            <h2 className="text-2xl font-bold text-slate-900">
              {stateCode} Territory Details
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              Explore territories and counties
            </p>
          </div>

          <button
            onClick={handleClose}
            className="flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 transition-all hover:bg-slate-100 hover:text-slate-900 hover:border-slate-300 hover:scale-110"
            aria-label="Close modal"
          >
            <svg
              className="h-5 w-5"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M6 18L18 6M6 6l12 12"
              />
            </svg>
          </button>
        </div>

        {/* Content */}
        <div className="overflow-y-auto max-h-[calc(90vh-88px)]">
          <div className="p-6">
            {/* MAP - Full Width */}
            <div className="rounded-xl border border-slate-200 bg-linear-to-br from-slate-50 to-white p-4 shadow-sm">
              <ModalMap
                counties={counties}
                path={path}
                getTerritoryForCounty={getTerritoryForCounty}
                width={width}
                height={height}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function ModalMap({ counties, path, getTerritoryForCounty, width, height }) {
  const [hoveredTerritoryKey, setHoveredTerritoryKey] = useState(null);
  const [hoveredCountyId, setHoveredCountyId] = useState(null);
  const [hoverTooltip, setHoverTooltip] = useState(null);

  if (!path) return null;

  // Group counties by territory
  const territoryGroups = new Map();
  const nonTerritoryCounties = [];

  counties.forEach((c) => {
    const territory = getTerritoryForCounty(c);
    if (territory) {
      if (!territoryGroups.has(territory.key)) {
        territoryGroups.set(territory.key, {
          territory,
          counties: [],
        });
      }
      territoryGroups.get(territory.key).counties.push(c);
    } else {
      nonTerritoryCounties.push(c);
    }
  });

  return (
    <div className="relative">
      {/* Tooltip */}
      {hoverTooltip && (
        <div
          className="pointer-events-none absolute z-10 rounded-xl border border-slate-200 bg-white/95 px-3 py-2 text-xs shadow-lg backdrop-blur"
          style={{
            left: hoverTooltip.x,
            top: hoverTooltip.y,
            transform: "translate(10px, 10px)",
            maxWidth: 240,
          }}
        >
          <div className="font-semibold text-slate-900 text-sm">
            {hoverTooltip.title}
          </div>
          <div className="mt-0.5 font-medium text-slate-800 text-sm">
            {hoverTooltip.subtitle}
          </div>
        </div>
      )}

      <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full">
        {/* 1) Non-territory counties (gray background) */}
        {nonTerritoryCounties.map((c) => {
          const id = getCountyId(c);
          const d = path(c);
          if (!d) return null;

          return (
            <path
              key={`non-territory-${id}`}
              d={d}
              fill="#88A4BC"
              opacity={0.95}
              stroke="#88A4BC"
              strokeWidth={0.8}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          );
        })}

        {/* 2) Territory Groups - Colored fills */}
        {Array.from(territoryGroups.values()).map(
          ({ territory, counties: terrCounties }) => {
            const base = territoryColor(territory) || territory.color;
            const isHovered = hoveredTerritoryKey === territory.key;

            const mergedPath = terrCounties
              .map((c) => path(c))
              .filter(Boolean)
              .join(" ");

            return (
              <g key={`territory-group-${territory.key}`}>
                <path
                  d={mergedPath}
                  fill={isHovered ? "#E89F2D" : base}
                  fillOpacity={isHovered ? 1 : 0.97}
                  stroke={isHovered ? "#E89F2D" : base}
                  strokeWidth={isHovered ? 1 : 2}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  className="cursor-pointer"
                  style={{
                    transition:
                      "fill 140ms ease, fill-opacity 140ms ease, stroke 140ms ease",
                  }}
                  onMouseEnter={(e) => {
                    setHoveredTerritoryKey(territory.key);

                    const rect =
                      e.currentTarget.ownerSVGElement?.getBoundingClientRect();
                    if (!rect) return;

                    setHoverTooltip({
                      x: e.clientX - rect.left,
                      y: e.clientY - rect.top,
                      title: `${territory.label}`,
                      subtitle: "Click for Details",
                    });
                  }}
                  onMouseMove={(e) => {
                    const rect =
                      e.currentTarget.ownerSVGElement?.getBoundingClientRect();
                    if (!rect) return;

                    setHoverTooltip((t) =>
                      t
                        ? {
                            ...t,
                            x: e.clientX - rect.left,
                            y: e.clientY - rect.top,
                          }
                        : t,
                    );
                  }}
                  onMouseLeave={() => {
                    setHoveredTerritoryKey(null);
                    setHoverTooltip(null);
                  }}
                  onClick={() => {
                    if (territory.url) {
                      window.location.href = territory.url;
                    }
                  }}
                />
              </g>
            );
          },
        )}

        {/* 3) White county borders over everything */}
        {counties.map((c) => {
          const id = getCountyId(c);
          const d = path(c);
          if (!d) return null;

          return (
            <path
              key={`border-${id}`}
              d={d}
              fill="transparent"
              stroke="rgba(255,255,255,0.9)"
              strokeWidth={1.1}
              strokeLinejoin="round"
              strokeLinecap="round"
              pointerEvents="none"
            />
          );
        })}

        {/* 4) Interactive layer for county "Place Order" */}
        {counties.map((c) => {
          const id = getCountyId(c);
          const d = path(c);
          if (!d) return null;

          return (
            <path
              key={`county-interactive-${id}`}
              d={d}
              fill="transparent"
              stroke="transparent"
              strokeWidth={10}
              className="cursor-pointer"
              onMouseEnter={(e) => {
                setHoveredCountyId(id);

                const rect =
                  e.currentTarget.ownerSVGElement?.getBoundingClientRect();
                if (!rect) return;

                const name = cleanCountyName(getCountyName(c));
                setHoverTooltip({
                  x: e.clientX - rect.left,
                  y: e.clientY - rect.top,
                  title: name,
                  subtitle: "Place Order",
                });
              }}
              onMouseMove={(e) => {
                const rect =
                  e.currentTarget.ownerSVGElement?.getBoundingClientRect();
                if (!rect) return;

                setHoverTooltip((t) =>
                  t
                    ? {
                        ...t,
                        x: e.clientX - rect.left,
                        y: e.clientY - rect.top,
                      }
                    : t,
                );
              }}
              onMouseLeave={() => {
                setHoveredCountyId(null);
                setHoverTooltip(null);
              }}
              onClick={(e) => {
                e.stopPropagation();
                window.location.href =
                  "https://veloxval.com/order-an-appraisal/";
              }}
            />
          );
        })}

        {/* 5) County labels - positioned below center */}
        {counties.map((c) => {
          const d = path(c);
          if (!d) return null;

          const [x, y] = path.centroid(c);
          const name = cleanCountyName(getCountyName(c));
          if (!name) return null;

          return (
            <text
              key={`label-${getCountyId(c)}`}
              x={x}
              y={y + 10}
              textAnchor="middle"
              dominantBaseline="middle"
              className="select-none fill-white"
              style={{
                fontSize: 9,
                pointerEvents: "none",
                opacity: 0.95,
                fontWeight: 500,
              }}
            >
              {name}
            </text>
          );
        })}

        {/* 6) Territory bullet markers - positioned above center */}
        {Array.from(territoryGroups.values()).map(
          ({ territory, counties: terrCounties }) => {
            // Calculate centroid of the entire territory
            const allPoints = [];
            terrCounties.forEach((c) => {
              const d = path(c);
              if (d) {
                const [cx, cy] = path.centroid(c);
                allPoints.push([cx, cy]);
              }
            });

            if (allPoints.length === 0) return null;

            // Average all centroids to get territory center
            const avgX =
              allPoints.reduce((sum, [x]) => sum + x, 0) / allPoints.length;
            const avgY =
              allPoints.reduce((sum, [, y]) => sum + y, 0) / allPoints.length;

            // Position bullet slightly above center to avoid county labels
            const bulletX = avgX;
            const bulletY = avgY - 12;

            const isHovered = hoveredTerritoryKey === territory.key;

            return (
              <g key={`territory-bullet-${territory.key}`}>
                {/* Bullet circle - positioned above territory center */}
                <circle
                  cx={bulletX}
                  cy={bulletY}
                  r={isHovered ? 8 : 6}
                  fill={isHovered ? "#EF4444" : "#DC2626"}
                  stroke="white"
                  strokeWidth={2}
                  className="cursor-pointer"
                  style={{
                    transition: "all 140ms ease",
                  }}
                  onMouseEnter={(e) => {
                    setHoveredTerritoryKey(territory.key);

                    const rect =
                      e.currentTarget.ownerSVGElement?.getBoundingClientRect();
                    if (!rect) return;

                    setHoverTooltip({
                      x: e.clientX - rect.left,
                      y: e.clientY - rect.top,
                      title: `${territory.label}`,
                      subtitle: "Click for Details",
                    });
                  }}
                  onMouseMove={(e) => {
                    const rect =
                      e.currentTarget.ownerSVGElement?.getBoundingClientRect();
                    if (!rect) return;

                    setHoverTooltip((t) =>
                      t
                        ? {
                            ...t,
                            x: e.clientX - rect.left,
                            y: e.clientY - rect.top,
                          }
                        : t,
                    );
                  }}
                  onMouseLeave={() => {
                    setHoveredTerritoryKey(null);
                    setHoverTooltip(null);
                  }}
                  onClick={() => {
                    if (territory.url) {
                      window.location.href = territory.url;
                    }
                  }}
                />
              </g>
            );
          },
        )}
      </svg>
    </div>
  );
}
