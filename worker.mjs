import {validState} from "./admin-assets/validation.mjs";

const TTL=8*3600;
const encoder=new TextEncoder();
const secure={"Cache-Control":"no-store","X-Content-Type-Options":"nosniff",
              "X-Frame-Options":"DENY","Referrer-Policy":"same-origin"};
const reply=(body,status=200,type="text/plain; charset=utf-8",headers={})=>
  new Response(body,{status,headers:{...secure,"Content-Type":type,...headers}});
const json=(data,status=200)=>reply(JSON.stringify(data),status,"application/json");
const hex=bytes=>Array.from(new Uint8Array(bytes),v=>v.toString(16).padStart(2,"0")).join("");
async function signature(secret,value){
  const key=await crypto.subtle.importKey("raw",encoder.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  return hex(await crypto.subtle.sign("HMAC",key,encoder.encode(value)));
}
function equal(a,b){
  if(a.length!==b.length)return false;
  let diff=0;
  for(let i=0;i<a.length;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i);
  return diff===0;
}
function cookie(value,age){return `daily_admin=${value}; Max-Age=${age}; Path=/admin; Secure; HttpOnly; SameSite=Strict`;}
async function authorized(req,secret){
  const token=/(?:^|;\s*)daily_admin=(\d+)\.([a-f0-9]{64})(?:;|$)/.exec(req.headers.get("Cookie")||"");
  return token && Number(token[1])>Date.now()/1000 && equal(token[2],await signature(secret,"session:"+token[1]));
}
function declaredSize(req,max){
  const size=Number(req.headers.get("Content-Length"));
  return !size||size<=max;
}
async function loginPage(env,req,error=""){
  const asset=await env.ASSETS.fetch(new URL("/admin-assets/login.html",req.url));
  return reply((await asset.text()).replace("{{message}}",error),error?401:200,"text/html; charset=utf-8");
}
async function storeImage(env,req,png){
  if(!declaredSize(req,13_000_000))return reply("이미지가 너무 큽니다.",413);
  const {data}=await req.json();
  const match=typeof data==="string" && /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(data);
  if(!match|| (png && match[1]!=="png") || match[2].length>12_000_000)return reply("지원하는 이미지가 아닙니다.",400);
  const raw=Uint8Array.from(atob(match[2]),c=>c.charCodeAt(0));
  const kind=match[1];
  const actual=raw[0]===137&&raw[1]===80&&raw[2]===78&&raw[3]===71?"png":
    raw[0]===255&&raw[1]===216?"jpeg":
    String.fromCharCode(...raw.slice(0,4))==="RIFF"&&String.fromCharCode(...raw.slice(8,12))==="WEBP"?"webp":"";
  if(actual!==kind)return reply("이미지 형식이 일치하지 않습니다.",400);
  const id=hex(await crypto.subtle.digest("SHA-256",raw));
  await env.FILES.put((png?"exports/":"images/")+id,raw,{httpMetadata:{contentType:"image/"+kind}});
  return json({ref:"/admin/api/media/"+id});
}
async function handle(req,env){
  const url=new URL(req.url), path=url.pathname;
  if(path.startsWith("/admin-assets/"))
    return /^\/admin-assets\/(editor\.js|style\.css|html2canvas\.min\.js)$/.test(path)
      ? env.ASSETS.fetch(req) : reply("페이지를 찾을 수 없습니다.",404);
  if(path!=="/admin"&&!path.startsWith("/admin/"))return env.ASSETS.fetch(req);
  if(path==="/admin/")return Response.redirect(new URL("/admin",url),302);
  if(!env.ADMIN_PASSWORD)return reply("관리자 암호가 설정되지 않았습니다.",503);
  const unsafe=!["GET","HEAD"].includes(req.method);
  if(unsafe&&(req.headers.get("Sec-Fetch-Site")==="cross-site"||
     (req.headers.has("Origin")&&req.headers.get("Origin")!==url.origin)))return reply("허용되지 않은 요청입니다.",403);
  if(path==="/admin/login"&&req.method==="POST"){
    if(!declaredSize(req,1000))return reply("요청이 너무 큽니다.",413);
    const password=String((await req.formData()).get("password")||"");
    const expected=await signature(env.ADMIN_PASSWORD,"login:"+env.ADMIN_PASSWORD);
    if(!equal(expected,await signature(env.ADMIN_PASSWORD,"login:"+password)))
      return loginPage(env,req,"암호를 확인해 주세요.");
    const expires=Math.floor(Date.now()/1000)+TTL;
    const token=expires+"."+await signature(env.ADMIN_PASSWORD,"session:"+expires);
    return reply("",303,"text/plain",{"Location":"/admin","Set-Cookie":cookie(token,TTL)});
  }
  if(!await authorized(req,env.ADMIN_PASSWORD)){
    return path==="/admin"&&req.method==="GET"?loginPage(env,req):reply("관리자 로그인이 필요합니다.",401);
  }
  if(path==="/admin"&&req.method==="GET"){
    const asset=await env.ASSETS.fetch(new URL("/admin-assets/index.html",url));
    return reply(asset.body,200,"text/html; charset=utf-8");
  }
  if(path==="/admin/api/logout"&&req.method==="POST")
    return reply("{}",200,"application/json",{"Set-Cookie":cookie("",0)});
  if(path==="/admin/api/seed"&&req.method==="GET"){
    const asset=await env.ASSETS.fetch(new URL("/admin-assets/seed.json",url));
    return json({state:await asset.json()});
  }
  if(path==="/admin/api/state"){
    if(req.method==="GET"){
      const row=await env.DB.prepare("SELECT state FROM card_project WHERE id=1").first();
      return json({state:row?JSON.parse(row.state):null});
    }
    if(req.method==="PUT"){
      if(!declaredSize(req,400_000))return reply("편집 내용이 너무 큽니다.",413);
      const {state}=await req.json();
      if(!validState(state))return reply("카드 편집 내용을 확인해 주세요.",400);
      await env.DB.prepare("INSERT INTO card_project VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET state=excluded.state")
        .bind(JSON.stringify(state)).run();
      return json({ok:true});
    }
    if(req.method==="DELETE"){
      await env.DB.prepare("DELETE FROM card_project WHERE id=1").run();
      return json({ok:true});
    }
  }
  if(req.method==="POST"&&["/admin/api/image","/admin/api/png"].includes(path))
    return storeImage(env,req,path.endsWith("/png"));
  const seed=/^\/admin\/api\/seed-image\/(card-[1-4]\.png)$/.exec(path);
  if(seed && req.method==="GET"){
    const image=await env.ASSETS.fetch(new URL("/admin-assets/seed/"+seed[1],url));
    return reply(image.body,image.status,"image/png");
  }
  const file=/^\/admin\/api\/media\/([a-f0-9]{64})$/.exec(path);
  if(file && req.method==="GET"){
    const object=await env.FILES.get("images/"+file[1]) || await env.FILES.get("exports/"+file[1]);
    if(object)return reply(object.body,200,object.httpMetadata.contentType);
  }
  return reply("페이지를 찾을 수 없습니다.",404);
}
export default {async fetch(req,env){
  try{return await handle(req,env);}
  catch(error){
    if(error instanceof SyntaxError || error instanceof TypeError || error instanceof DOMException)
      return reply("요청 형식을 확인해 주세요.",400);
    console.error(error);
    return reply("저장소 요청에 실패했습니다.",500);
  }
}};
