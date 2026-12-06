/** goong-js, the same map library as the web (`@goongmaps/goong-map-react` wraps it). */
const GOONG_JS = 'https://cdn.jsdelivr.net/npm/@goongmaps/goong-js@1.0.9/dist';

/**
 * The page inside the WebView. `key` is the Goong maptiles key (EXPO_PUBLIC_GOONG_MAPTILES_KEY);
 * without one, or when Goong refuses it, the street map falls back to Esri's keyless tiles so
 * the map still draws. Satellite is Esri imagery with Esri's names on top, as on the web.
 */
export function mapHtml(key: string): string {
  return `<!doctype html><html><head>
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no"/>
<link rel="stylesheet" href="${GOONG_JS}/goong-js.css"/>
<script src="${GOONG_JS}/goong-js.js"></script>
<style>
html,body,#m{margin:0;height:100%;background:#EEF3EF;-webkit-tap-highlight-color:transparent}
.pin{display:flex;align-items:center;justify-content:center;font:700 11px/1 -apple-system,Roboto,sans-serif;
 border-radius:10px;padding:5px 7px;white-space:nowrap;border:2px solid #fff;box-shadow:0 2px 6px rgba(17,28,43,.35)}
.pin.dash{border-style:dashed}
.dia{width:14px;height:14px;border:2px solid #fff;border-radius:3px;box-shadow:0 2px 6px rgba(17,28,43,.35);transform:rotate(45deg)}
.pin.sel{outline:3px solid #EE5500;outline-offset:1px;transform:scale(1.15)}
.me{width:16px;height:16px;border-radius:50%;background:#0A5FA8;border:3px solid #fff;box-shadow:0 0 0 6px rgba(10,95,168,.22)}
.mapboxgl-ctrl-attrib{font-size:9px}
</style></head><body><div id="m"></div><script>
var KEY=${JSON.stringify(key)};
var post=function(o){window.ReactNativeWebView&&window.ReactNativeWebView.postMessage(JSON.stringify(o))};
var E='https://server.arcgisonline.com/ArcGIS/rest/services/',T='/MapServer/tile/{z}/{y}/{x}';
function esri(s){return{type:'raster',tiles:[E+s+T],tileSize:256,maxzoom:19,attribution:'Tiles &copy; Esri'}}
var ESRI_STREET={version:8,sources:{s:esri('World_Street_Map')},layers:[{id:'s',type:'raster',source:'s'}]};
var ESRI_SAT={version:8,sources:{i:esri('World_Imagery'),l:esri('Reference/World_Boundaries_and_Places')},layers:[{id:'i',type:'raster',source:'i'},{id:'l',type:'raster',source:'l'}]};
var GOONG='https://tiles.goong.io/assets/goong_map_web.json';
var goong=!!KEY,cur='street';
if(goong)goongjs.accessToken=KEY;
var map=new goongjs.Map({container:'m',style:goong?GOONG:ESRI_STREET,center:[108.2155,16.0607],zoom:16,maxZoom:20,
 attributionControl:false,dragRotate:false,pitchWithRotate:false});
map.touchZoomRotate.disableRotation();
map.addControl(new goongjs.AttributionControl({compact:true}));
function streetStyle(){return goong?GOONG:ESRI_STREET}
// A refused or missing key: keep a working map on Esri's keyless tiles rather than a blank one.
map.on('error',function(e){var st=e&&e.error&&e.error.status;if(goong&&(st===401||st===403)){goong=false;if(cur==='street')map.setStyle(ESRI_STREET);post({t:'fallback'})}});
window.__layer=function(k){if(k===cur)return;cur=k;map.setStyle(k==='satellite'?ESRI_SAT:streetStyle())};
var ms=[],objs=[],meMk=null;
function pinEl(p){var o=document.createElement('div');o.style.zIndex=p.selected?'2':'1';var i=document.createElement('div');
 if(p.shape==='diamond'){i.className='dia';i.style.background=p.fill}
 else{i.className='pin'+(p.dashed?' dash':'')+(p.selected?' sel':'');i.style.background=p.fill;i.style.color=p.ink;i.textContent=p.label||'\\u00a0'}
 o.appendChild(i);o.addEventListener('click',function(e){e.stopPropagation();post({t:'marker',id:p.id})});return o}
function pad(){var c=map.getContainer();return Math.min(48,Math.floor(Math.min(c.clientWidth,c.clientHeight)/5))}
function fitAll(d){if(!ms.length)return;var b=new goongjs.LngLatBounds();ms.forEach(function(p){b.extend([p.longitude,p.latitude])});map.fitBounds(b,{padding:pad(),maxZoom:18,duration:d})}
window.__setMarkers=function(list,fit){objs.forEach(function(m){m.remove()});objs=[];ms=list;
 list.forEach(function(p){objs.push(new goongjs.Marker({element:pinEl(p),anchor:'center'}).setLngLat([p.longitude,p.latitude]).addTo(map))});
 if(fit&&list.length)fitAll(0)};
window.__setMe=function(p){if(meMk){meMk.remove();meMk=null}if(p){var d=document.createElement('div');d.className='me';meMk=new goongjs.Marker({element:d,anchor:'center'}).setLngLat([p.longitude,p.latitude]).addTo(map)}};
window.__fly=function(a,b,z){map.flyTo({center:[b,a],zoom:z||map.getZoom(),duration:500})};
window.__fit=function(){fitAll(400)};
window.__view=function(a,b,z){map.jumpTo({center:[b,a],zoom:z})};
window.__static=function(){map.dragPan.disable();map.scrollZoom.disable();map.boxZoom.disable();map.doubleClickZoom.disable();map.touchZoomRotate.disable();map.keyboard.disable()};
var sendB=function(){var b=map.getBounds();post({t:'bounds',minLat:b.getSouth(),maxLat:b.getNorth(),minLng:b.getWest(),maxLng:b.getEast()})};
map.on('moveend',sendB);map.once('load',sendB);
map.on('click',function(e){post({t:'tap',lat:e.lngLat.lat,lng:e.lngLat.lng})});
post({t:'ready'});
</script></body></html>`;
}
