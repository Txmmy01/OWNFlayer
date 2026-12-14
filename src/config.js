const FALSE_VALUES=new Set(['false','0','no','off','n']);
const TRUE_VALUES=new Set(['true','1','yes','on','y']);
export function parseBoolean(value,fallback){if(value===undefined||value===null)return fallback;const normalized=String(value).trim().toLowerCase();if(FALSE_VALUES.has(normalized))return false;if(TRUE_VALUES.has(normalized))return true;return fallback;}
export function loadConfig(env=process.env){
 const clean=value=>typeof value==='string'?value.trim():'';
 const version=clean(env.MC_VERSION);
 return {host:clean(env.MC_HOST)||undefined,port:clean(env.MC_PORT)||25565,username:clean(env.MC_USERNAME)||undefined,version:!version||version.toLowerCase()==='auto'?false:version,authCacheDir:clean(env.AUTH_CACHE_DIR)||'.auth',reconnect:parseBoolean(env.AUTO_RECONNECT,true)};
}
