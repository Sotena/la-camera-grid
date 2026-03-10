import { useState, useEffect, useRef } from "react";

const ARCGIS_URL = "https://caltrans-gis.dot.ca.gov/arcgis/rest/services/chhighway/CCTV/FeatureServer/0/query";

const LA_CENTER = [34.05, -118.35];
const DEFAULT_ZOOM = 10;

const STATUS_COLORS = {
  active: "#00ff88",
  inactive: "#ff3355",
};

export default function LACameraGrid() {
  const [cameras, setCameras] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [selected, setSelected] = useState(null);
  const [filter, setFilter] = useState("all");
  const [searchTerm, setSearchTerm] = useState("");
  const [mapReady, setMapReady] = useState(false);
  const mapRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const markersRef = useRef([]);
  const leafletLoaded = useRef(false);

  // Load Leaflet
  useEffect(() => {
    if (leafletLoaded.current) return;
    leafletLoaded.current = true;

    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css";
    document.head.appendChild(link);

    const script = document.createElement("script");
    script.src = "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js";
    script.onload = () => setMapReady(true);
    document.head.appendChild(script);
  }, []);

  // Initialize map
  useEffect(() => {
    if (!mapReady || !mapRef.current || mapInstanceRef.current) return;

    const L = window.L;
    const map = L.map(mapRef.current, {
      center: LA_CENTER,
      zoom: DEFAULT_ZOOM,
      zoomControl: false,
    });

    // Satellite tiles (Esri World Imagery)
    L.tileLayer(
      "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
      { attribution: "Tiles &copy; Esri", maxZoom: 19 }
    ).addTo(map);

    // Road labels overlay
    L.tileLayer(
      "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}",
      { maxZoom: 19, opacity: 0.6 }
    ).addTo(map);

    L.control.zoom({ position: "bottomright" }).addTo(map);
    mapInstanceRef.current = map;
  }, [mapReady]);

  // Fetch cameras
  useEffect(() => {
    async function fetchCameras() {
      setLoading(true);
      try {
        const params = new URLSearchParams({
          where: "District='7'",
          outFields: "*",
          f: "json",
          resultRecordCount: "2000",
        });
        const resp = await fetch(`${ARCGIS_URL}?${params}`);
        if (!resp.ok) throw new Error("API request failed");
        const data = await resp.json();
        if (data.features) {
          const parsed = data.features
            .map((f) => {
              const a = f.attributes;
              const geom = f.geometry;
              return {
                id: a.OBJECTID || a.index || Math.random(),
                name: a.Location || a.location || "Unknown",
                nearbyPlace: a.NearbyPlace || a.nearbyPlace || "",
                route: a.Route || a.route || "",
                direction: a.Direction || a.direction || "",
                county: a.County || a.county || "",
                lat: geom?.y || a.Latitude || a.latitude,
                lng: geom?.x || a.Longitude || a.longitude,
                imageUrl: a.ImageURL || a.CurrentImageURL || a.currentImageURL || a.imageURL || "",
                streamUrl: a.StreamingVideoURL || a.streamingVideoURL || "",
                inService: a.InService === "true" || a.inService === "true" || a.InService === true,
              };
            })
            .filter((c) => c.lat && c.lng);
          setCameras(parsed);
        }
      } catch (err) {
        setError(err.message);
        setCameras(SAMPLE_CAMERAS);
      }
      setLoading(false);
    }
    fetchCameras();
  }, []);

  // Update markers
  useEffect(() => {
    if (!mapInstanceRef.current || !window.L) return;
    const L = window.L;
    const map = mapInstanceRef.current;

    markersRef.current.forEach((m) => map.removeLayer(m));
    markersRef.current = [];

    const filtered = cameras.filter((c) => {
      if (filter === "active" && !c.inService) return false;
      if (filter === "inactive" && c.inService) return false;
      if (searchTerm) {
        const s = searchTerm.toLowerCase();
        return (
          c.name.toLowerCase().includes(s) ||
          c.route.toLowerCase().includes(s) ||
          c.nearbyPlace.toLowerCase().includes(s) ||
          c.county.toLowerCase().includes(s)
        );
      }
      return true;
    });

    filtered.forEach((cam) => {
      const color = cam.inService ? STATUS_COLORS.active : STATUS_COLORS.inactive;
      const glow = cam.inService ? "rgba(0,255,136,0.4)" : "rgba(255,51,85,0.3)";

      const icon = L.divIcon({
        className: "",
        html: `<div style="
          width:12px;height:12px;background:${color};border-radius:50%;
          border:2px solid rgba(0,0,0,0.6);
          box-shadow:0 0 8px ${glow},0 0 16px ${glow};
          cursor:pointer;transition:transform 0.15s ease;
        " onmouseenter="this.style.transform='scale(2)';this.style.boxShadow='0 0 16px ${color},0 0 30px ${color}'"
           onmouseleave="this.style.transform='scale(1)';this.style.boxShadow='0 0 8px ${glow},0 0 16px ${glow}'"
        ></div>`,
        iconSize: [12, 12],
        iconAnchor: [6, 6],
      });

      const marker = L.marker([cam.lat, cam.lng], { icon });

      marker.bindTooltip(
        `<div style="font-family:'JetBrains Mono',monospace;font-size:11px;">
          <div style="font-weight:600;color:#e0e0e0;">${cam.name}</div>
          <div style="color:#78909c;font-size:9px;margin-top:2px;">${cam.route} ${cam.direction} // ${cam.county || cam.nearbyPlace}</div>
          <div style="color:${color};font-size:9px;margin-top:3px;">${cam.inService ? "ONLINE" : "OFFLINE"}</div>
        </div>`,
        { className: "custom-tooltip", direction: "top", offset: [0, -8] }
      );

      marker.on("click", () => setSelected(cam));
      marker.addTo(map);
      markersRef.current.push(marker);
    });
  }, [cameras, filter, searchTerm]);

  const activeCount = cameras.filter((c) => c.inService).length;
  const inactiveCount = cameras.length - activeCount;

  const filteredCameras = cameras.filter((c) => {
    if (filter === "active" && !c.inService) return false;
    if (filter === "inactive" && c.inService) return false;
    if (searchTerm) {
      const s = searchTerm.toLowerCase();
      return (
        c.name.toLowerCase().includes(s) ||
        c.route.toLowerCase().includes(s) ||
        c.nearbyPlace.toLowerCase().includes(s) ||
        c.county.toLowerCase().includes(s)
      );
    }
    return true;
  });

  return (
    <div style={{
      background: "#060a0f", height: "100vh",
      fontFamily: "'JetBrains Mono','Fira Code','SF Mono',monospace",
      color: "#c8d6e5", display: "flex", flexDirection: "column", overflow: "hidden",
    }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@300;400;500;700&family=Orbitron:wght@400;700;900&display=swap');
        * { box-sizing: border-box; margin: 0; padding: 0; }
        .custom-tooltip .leaflet-tooltip-content-wrapper {
          background: rgba(6,10,15,0.95) !important;
          border: 1px solid rgba(0,255,136,0.2) !important;
          border-radius: 3px !important; padding: 0 !important;
          box-shadow: 0 4px 20px rgba(0,0,0,0.6) !important;
        }
        .custom-tooltip .leaflet-tooltip-tip { border-top-color: rgba(6,10,15,0.95) !important; }
        .leaflet-tooltip { padding: 8px 12px !important; }
        .leaflet-container { background: #060a0f !important; }
        .leaflet-control-zoom a {
          background: rgba(6,10,15,0.9) !important; color: #00ff88 !important;
          border-color: rgba(0,255,136,0.15) !important;
          font-family: 'JetBrains Mono', monospace !important;
        }
        .leaflet-control-zoom a:hover { background: rgba(0,255,136,0.1) !important; }
        @keyframes pulse {
          0%,100% { box-shadow: 0 0 4px currentColor; }
          50% { box-shadow: 0 0 12px currentColor, 0 0 20px currentColor; }
        }
        @keyframes fadeIn { from { opacity:0;transform:translateY(10px); } to { opacity:1;transform:translateY(0); } }
        .modal-overlay {
          position:fixed;inset:0;background:rgba(0,0,0,0.85);z-index:1000;
          display:flex;align-items:center;justify-content:center;
          backdrop-filter:blur(8px);animation:fadeIn 0.2s ease;
        }
        .modal-content {
          background:#0a0f18;border:1px solid rgba(0,255,136,0.2);
          border-radius:4px;max-width:720px;width:92%;
          animation:fadeIn 0.3s ease;overflow:hidden;
        }
        .stat-pill {
          display:inline-flex;align-items:center;gap:6px;
          padding:4px 12px;border-radius:2px;font-size:11px;
          letter-spacing:0.5px;border:1px solid rgba(255,255,255,0.08);
        }
        input[type="text"] {
          background:rgba(255,255,255,0.04);border:1px solid rgba(0,255,136,0.15);
          color:#c8d6e5;padding:8px 14px;font-family:inherit;font-size:12px;
          border-radius:2px;outline:none;transition:border-color 0.2s;
        }
        input[type="text"]:focus { border-color:rgba(0,255,136,0.4); }
        input[type="text"]::placeholder { color:rgba(200,214,229,0.3); }
        .filter-btn {
          background:transparent;border:1px solid rgba(255,255,255,0.08);
          color:#607d8b;padding:6px 14px;font-family:inherit;font-size:11px;
          cursor:pointer;letter-spacing:0.5px;transition:all 0.2s;
          border-radius:2px;text-transform:uppercase;
        }
        .filter-btn:hover { border-color:rgba(0,255,136,0.3);color:#90a4ae; }
        .filter-btn.on { border-color:#00ff88;color:#00ff88;background:rgba(0,255,136,0.05); }
        .cam-list-item {
          padding:10px 16px;border-bottom:1px solid rgba(255,255,255,0.03);
          cursor:pointer;transition:background 0.15s;
          display:flex;align-items:center;gap:10px;
        }
        .cam-list-item:hover { background:rgba(0,255,136,0.04); }
        ::-webkit-scrollbar { width:4px; }
        ::-webkit-scrollbar-track { background:transparent; }
        ::-webkit-scrollbar-thumb { background:rgba(0,255,136,0.15);border-radius:2px; }
      `}</style>

      {/* Header */}
      <div style={{
        padding:"16px 24px 10px",borderBottom:"1px solid rgba(0,255,136,0.08)",
        display:"flex",alignItems:"center",justifyContent:"space-between",
        flexWrap:"wrap",gap:12,flexShrink:0,
      }}>
        <div style={{ display:"flex",alignItems:"center",gap:14 }}>
          <div style={{
            width:8,height:8,borderRadius:"50%",background:"#00ff88",
            boxShadow:"0 0 12px #00ff88",animation:"pulse 2s infinite",
          }} />
          <div>
            <h1 style={{
              fontFamily:"'Orbitron',sans-serif",fontSize:16,fontWeight:700,
              color:"#e0e0e0",letterSpacing:4,textTransform:"uppercase",
            }}>LA SURVEILLANCE GRID</h1>
            <div style={{ fontSize:9,color:"#546e7a",letterSpacing:2,marginTop:2 }}>
              CALTRANS DISTRICT 7 // PUBLIC CCTV NETWORK
            </div>
          </div>
        </div>
        <div style={{ display:"flex",alignItems:"center",gap:10,flexWrap:"wrap" }}>
          <div className="stat-pill" style={{ background:"rgba(0,255,136,0.06)" }}>
            <div style={{ width:6,height:6,borderRadius:"50%",background:STATUS_COLORS.active }} />
            <span style={{ color:"#00ff88" }}>{activeCount} ONLINE</span>
          </div>
          <div className="stat-pill" style={{ background:"rgba(255,51,85,0.06)" }}>
            <div style={{ width:6,height:6,borderRadius:"50%",background:STATUS_COLORS.inactive }} />
            <span style={{ color:"#ff3355" }}>{inactiveCount} OFFLINE</span>
          </div>
          <div className="stat-pill" style={{ background:"rgba(255,255,255,0.03)" }}>
            <span style={{ color:"#78909c" }}>{cameras.length} TOTAL</span>
          </div>
        </div>
      </div>

      {/* Controls */}
      <div style={{
        padding:"10px 24px",display:"flex",alignItems:"center",gap:12,
        borderBottom:"1px solid rgba(255,255,255,0.03)",flexWrap:"wrap",flexShrink:0,
      }}>
        <input type="text" placeholder="Search cameras, routes, locations..."
          value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} style={{ width:260 }}
        />
        <div style={{ display:"flex",gap:6 }}>
          {["all","active","inactive"].map((f) => (
            <button key={f} className={`filter-btn ${filter===f?"on":""}`} onClick={() => setFilter(f)}>{f}</button>
          ))}
        </div>
        <div style={{ marginLeft:"auto",fontSize:10,color:"#37474f",letterSpacing:1 }}>
          {filteredCameras.length} CAMERAS
        </div>
      </div>

      {/* Main */}
      <div style={{ flex:1,display:"flex",overflow:"hidden",position:"relative" }}>
        {/* Map */}
        <div style={{ flex:1,position:"relative" }}>
          <div ref={mapRef} style={{ width:"100%",height:"100%" }} />
          {loading && (
            <div style={{
              position:"absolute",inset:0,zIndex:500,display:"flex",flexDirection:"column",
              alignItems:"center",justifyContent:"center",background:"rgba(6,10,15,0.9)",gap:16,
            }}>
              <div style={{
                width:40,height:40,border:"2px solid rgba(0,255,136,0.1)",
                borderTop:"2px solid #00ff88",borderRadius:"50%",animation:"spin 1s linear infinite",
              }} />
              <style>{`@keyframes spin { to { transform:rotate(360deg); } }`}</style>
              <div style={{ fontSize:12,color:"#37474f",letterSpacing:2 }}>CONNECTING TO CALTRANS NETWORK...</div>
            </div>
          )}
          {error && (
            <div style={{
              position:"absolute",top:12,left:12,zIndex:500,background:"rgba(255,170,0,0.1)",
              border:"1px solid rgba(255,170,0,0.2)",padding:"6px 12px",borderRadius:2,
              fontSize:10,color:"#ffaa00",
            }}>LIVE API UNAVAILABLE -- SHOWING CACHED DATA</div>
          )}
          <div style={{
            position:"absolute",top:12,right:12,zIndex:500,background:"rgba(6,10,15,0.7)",
            border:"1px solid rgba(0,255,136,0.08)",padding:"8px 12px",borderRadius:2,
            fontSize:9,color:"rgba(0,255,136,0.3)",fontFamily:"'Orbitron',sans-serif",
            letterSpacing:1,pointerEvents:"none",
          }}>DISTRICT 7 // LOS ANGELES METRO</div>
        </div>

        {/* Side Panel */}
        <div style={{
          width:300,borderLeft:"1px solid rgba(0,255,136,0.08)",
          overflowY:"auto",background:"rgba(0,0,0,0.3)",flexShrink:0,
        }}>
          <div style={{
            padding:"10px 16px",borderBottom:"1px solid rgba(255,255,255,0.05)",
            fontSize:10,color:"#37474f",letterSpacing:2,textTransform:"uppercase",
            position:"sticky",top:0,background:"rgba(6,10,15,0.95)",zIndex:2,
          }}>Camera Index</div>
          {filteredCameras.map((cam) => (
            <div key={cam.id} className="cam-list-item" onClick={() => {
              setSelected(cam);
              if (mapInstanceRef.current) mapInstanceRef.current.flyTo([cam.lat,cam.lng],14,{duration:0.8});
            }}>
              <div style={{
                width:6,height:6,borderRadius:"50%",
                background:cam.inService?STATUS_COLORS.active:STATUS_COLORS.inactive,
                flexShrink:0,boxShadow:cam.inService?`0 0 6px ${STATUS_COLORS.active}`:"none",
              }} />
              <div style={{ flex:1,minWidth:0 }}>
                <div style={{ fontSize:11,color:"#b0bec5",whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis" }}>
                  {cam.name}
                </div>
                <div style={{ fontSize:9,color:"#37474f",marginTop:2 }}>
                  {cam.route} {cam.direction} // {cam.county||cam.nearbyPlace}
                </div>
              </div>
              <div style={{ fontSize:8,color:"#263238",fontFamily:"'Orbitron',sans-serif" }}>
                {cam.streamUrl&&cam.streamUrl!=="Not Reported"?"LIVE":"IMG"}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Modal */}
      {selected && (
        <div className="modal-overlay" onClick={() => setSelected(null)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div style={{
              padding:"16px 20px",borderBottom:"1px solid rgba(0,255,136,0.1)",
              display:"flex",alignItems:"center",justifyContent:"space-between",
            }}>
              <div>
                <div style={{ display:"flex",alignItems:"center",gap:8 }}>
                  <div style={{
                    width:8,height:8,borderRadius:"50%",
                    background:selected.inService?STATUS_COLORS.active:STATUS_COLORS.inactive,
                    boxShadow:selected.inService?`0 0 8px ${STATUS_COLORS.active}`:"none",
                  }} />
                  <span style={{ fontSize:14,fontWeight:500,color:"#e0e0e0" }}>{selected.name}</span>
                </div>
                <div style={{ fontSize:10,color:"#546e7a",marginTop:4,letterSpacing:1 }}>
                  {selected.route} {selected.direction} // {selected.county} // {selected.lat.toFixed(4)}, {selected.lng.toFixed(4)}
                </div>
              </div>
              <button onClick={() => setSelected(null)} style={{
                background:"transparent",border:"1px solid rgba(255,255,255,0.1)",
                color:"#546e7a",width:32,height:32,display:"flex",alignItems:"center",
                justifyContent:"center",cursor:"pointer",fontSize:16,borderRadius:2,
              }}>x</button>
            </div>

            <div style={{
              background:"#000",position:"relative",minHeight:300,
              display:"flex",alignItems:"center",justifyContent:"center",
            }}>
              {selected.imageUrl&&selected.imageUrl!=="Not Reported" ? (
                <img src={selected.imageUrl} alt={selected.name}
                  style={{ width:"100%",height:"auto",display:"block" }}
                  onError={(e) => { e.target.style.display="none"; e.target.nextSibling.style.display="flex"; }}
                />
              ) : null}
              <div style={{
                display:selected.imageUrl&&selected.imageUrl!=="Not Reported"?"none":"flex",
                flexDirection:"column",alignItems:"center",gap:12,padding:40,color:"#37474f",
              }}>
                <div style={{ fontSize:40 }}>///</div>
                <div style={{ fontSize:11,letterSpacing:2 }}>NO FEED AVAILABLE</div>
              </div>
              <div style={{ position:"absolute",top:8,left:12,fontSize:9,color:"rgba(255,255,255,0.4)",letterSpacing:1 }}>
                CALTRANS D7 // {selected.name}
              </div>
              <div style={{ position:"absolute",top:8,right:12,display:"flex",alignItems:"center",gap:6 }}>
                <div style={{
                  width:6,height:6,borderRadius:"50%",
                  background:selected.inService?"#00ff88":"#ff3355",
                  animation:selected.inService?"pulse 2s infinite":"none",
                }} />
                <span style={{ fontSize:9,color:"rgba(255,255,255,0.4)",letterSpacing:1 }}>
                  {selected.inService?"ACTIVE":"OFFLINE"}
                </span>
              </div>
            </div>

            <div style={{
              padding:"12px 20px",display:"flex",gap:8,
              borderTop:"1px solid rgba(255,255,255,0.05)",
            }}>
              {selected.streamUrl&&selected.streamUrl!=="Not Reported" && (
                <a href={selected.streamUrl} target="_blank" rel="noopener noreferrer" style={{
                  padding:"8px 16px",background:"rgba(0,255,136,0.1)",
                  border:"1px solid rgba(0,255,136,0.25)",color:"#00ff88",
                  textDecoration:"none",fontSize:11,letterSpacing:1,borderRadius:2,
                }}>OPEN LIVE STREAM</a>
              )}
              {selected.imageUrl&&selected.imageUrl!=="Not Reported" && (
                <a href={selected.imageUrl} target="_blank" rel="noopener noreferrer" style={{
                  padding:"8px 16px",background:"rgba(255,255,255,0.03)",
                  border:"1px solid rgba(255,255,255,0.08)",color:"#78909c",
                  textDecoration:"none",fontSize:11,letterSpacing:1,borderRadius:2,
                }}>OPEN IMAGE DIRECT</a>
              )}
              <a href="https://cwwp2.dot.ca.gov/vm/iframemap.htm" target="_blank" rel="noopener noreferrer" style={{
                padding:"8px 16px",background:"rgba(255,255,255,0.03)",
                border:"1px solid rgba(255,255,255,0.08)",color:"#78909c",
                textDecoration:"none",fontSize:11,letterSpacing:1,borderRadius:2,marginLeft:"auto",
              }}>CALTRANS MAP</a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const SAMPLE_CAMERAS = [
  { id:1,name:"I-5 at SR-134",nearbyPlace:"Glendale",route:"I-5",direction:"North",county:"Los Angeles",lat:34.1478,lng:-118.2555,imageUrl:"https://cwwp2.dot.ca.gov/data/d7/cctv/image/i5-at-sr134/i5-at-sr134.jpg",streamUrl:"",inService:true },
  { id:2,name:"I-5 at SR-2",nearbyPlace:"Glendale",route:"I-5",direction:"South",county:"Los Angeles",lat:34.1312,lng:-118.2530,imageUrl:"",streamUrl:"",inService:true },
  { id:3,name:"SR-134 at Pacific Ave",nearbyPlace:"Glendale",route:"SR-134",direction:"East",county:"Los Angeles",lat:34.1480,lng:-118.2640,imageUrl:"",streamUrl:"",inService:true },
  { id:4,name:"I-210 at Foothill Blvd",nearbyPlace:"La Canada",route:"I-210",direction:"West",county:"Los Angeles",lat:34.2068,lng:-118.1945,imageUrl:"",streamUrl:"",inService:true },
  { id:5,name:"I-5 at Colorado Blvd",nearbyPlace:"Los Angeles",route:"I-5",direction:"North",county:"Los Angeles",lat:34.0960,lng:-118.2237,imageUrl:"",streamUrl:"",inService:true },
  { id:6,name:"US-101 at Cahuenga Blvd",nearbyPlace:"Hollywood",route:"US-101",direction:"North",county:"Los Angeles",lat:34.1010,lng:-118.3340,imageUrl:"",streamUrl:"",inService:true },
  { id:7,name:"US-101 at Vermont Ave",nearbyPlace:"Los Angeles",route:"US-101",direction:"South",county:"Los Angeles",lat:34.0760,lng:-118.2920,imageUrl:"",streamUrl:"",inService:true },
  { id:8,name:"I-10 at La Brea Ave",nearbyPlace:"Los Angeles",route:"I-10",direction:"West",county:"Los Angeles",lat:34.0360,lng:-118.3430,imageUrl:"",streamUrl:"",inService:false },
  { id:9,name:"I-10 at Robertson Blvd",nearbyPlace:"Los Angeles",route:"I-10",direction:"East",county:"Los Angeles",lat:34.0335,lng:-118.3810,imageUrl:"",streamUrl:"",inService:true },
  { id:10,name:"I-405 at Wilshire Blvd",nearbyPlace:"West LA",route:"I-405",direction:"North",county:"Los Angeles",lat:34.0450,lng:-118.4690,imageUrl:"",streamUrl:"",inService:true },
  { id:11,name:"I-405 at Sunset Blvd",nearbyPlace:"Brentwood",route:"I-405",direction:"South",county:"Los Angeles",lat:34.0630,lng:-118.4710,imageUrl:"",streamUrl:"",inService:true },
  { id:12,name:"I-110 at Adams Blvd",nearbyPlace:"Los Angeles",route:"I-110",direction:"South",county:"Los Angeles",lat:34.0167,lng:-118.2780,imageUrl:"",streamUrl:"",inService:true },
  { id:13,name:"I-110 at Florence Ave",nearbyPlace:"Los Angeles",route:"I-110",direction:"North",county:"Los Angeles",lat:33.9750,lng:-118.2790,imageUrl:"",streamUrl:"",inService:false },
  { id:14,name:"SR-2 at Glendale Blvd",nearbyPlace:"Silver Lake",route:"SR-2",direction:"North",county:"Los Angeles",lat:34.0870,lng:-118.2580,imageUrl:"",streamUrl:"",inService:true },
  { id:15,name:"I-710 at I-105",nearbyPlace:"Lynwood",route:"I-710",direction:"South",county:"Los Angeles",lat:33.9190,lng:-118.2120,imageUrl:"",streamUrl:"",inService:true },
  { id:16,name:"I-605 at I-10",nearbyPlace:"Baldwin Park",route:"I-605",direction:"North",county:"Los Angeles",lat:34.0650,lng:-117.9540,imageUrl:"",streamUrl:"",inService:true },
  { id:17,name:"SR-60 at Paramount Blvd",nearbyPlace:"South Gate",route:"SR-60",direction:"East",county:"Los Angeles",lat:33.9650,lng:-118.1650,imageUrl:"",streamUrl:"",inService:true },
  { id:18,name:"I-10 at I-15",nearbyPlace:"Ontario",route:"I-10",direction:"East",county:"San Bernardino",lat:34.0580,lng:-117.5830,imageUrl:"",streamUrl:"",inService:false },
  { id:19,name:"I-5 at I-605",nearbyPlace:"Santa Fe Springs",route:"I-5",direction:"South",county:"Los Angeles",lat:33.9410,lng:-118.0880,imageUrl:"",streamUrl:"",inService:true },
  { id:20,name:"US-101 at Topanga Canyon",nearbyPlace:"Woodland Hills",route:"US-101",direction:"West",county:"Los Angeles",lat:34.1680,lng:-118.6050,imageUrl:"",streamUrl:"",inService:true },
  { id:21,name:"I-405 at I-105",nearbyPlace:"Hawthorne",route:"I-405",direction:"South",county:"Los Angeles",lat:33.9300,lng:-118.3720,imageUrl:"",streamUrl:"",inService:true },
  { id:22,name:"SR-134 at I-5",nearbyPlace:"Burbank",route:"SR-134",direction:"West",county:"Los Angeles",lat:34.1510,lng:-118.3020,imageUrl:"",streamUrl:"",inService:true },
  { id:23,name:"I-210 at Lake Ave",nearbyPlace:"Pasadena",route:"I-210",direction:"East",county:"Los Angeles",lat:34.1790,lng:-118.1340,imageUrl:"",streamUrl:"",inService:true },
  { id:24,name:"SR-170 at Magnolia Blvd",nearbyPlace:"North Hollywood",route:"SR-170",direction:"South",county:"Los Angeles",lat:34.1690,lng:-118.3760,imageUrl:"",streamUrl:"",inService:true },
  { id:25,name:"I-10 at I-405",nearbyPlace:"West LA",route:"I-10",direction:"West",county:"Los Angeles",lat:34.0320,lng:-118.4450,imageUrl:"",streamUrl:"",inService:true },
];
