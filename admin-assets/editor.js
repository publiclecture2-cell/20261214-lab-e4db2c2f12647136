const $ = id => document.getElementById(id);
const width=1080, height=1350;
const fonts={sans:'"Noto Sans CJK KR",sans-serif',serif:'"Noto Serif CJK KR",serif'};
const text=(value,y)=>({type:"text",text:value,x:80,y,w:920,h:180,size:72,color:"#ffffff",font:"sans"});
const fresh=()=>({title:"",url:"",cards:Array.from({length:4},()=>({background:"#123a33",layers:[text("제목",100),text("본문",340)]}))});
let doc=fresh(), index=0, chosen=-1, fileMode;
const history=[];
const current=()=>doc.cards[index];
const layer=()=>current().layers[chosen];
const scale=()=>$("viewport").clientWidth/width;
const limit=(v,min,max)=>Math.max(min,Math.min(v,max));
const status=message=>$("status").textContent=message;
async function api(path,method="GET",body){
  const response=await fetch("/admin/api/"+path,{method,cache:"no-store",headers:body?{"Content-Type":"application/json"}:{},body:body?JSON.stringify(body):undefined});
  if(response.status===401){location.reload();throw Error("다시 로그인해 주세요.");}
  if(!response.ok)throw Error((await response.text())||"요청에 실패했습니다.");
  return response.json();
}
function remember(){
  history.push({doc:structuredClone(doc),index});
  if(history.length>30)history.shift();
  $("undo").disabled=false;
}
function select(n){
  chosen=n;
  $("card").querySelectorAll(".layer").forEach((el,i)=>el.classList.toggle("selected",i===n));
  $("fields").disabled=n<0;
  for(const key of ["font","size","color"]){
    $(key).disabled=layer()?.type!=="text";
    if(layer()?.type==="text")$(key).value=layer()[key];
  }
}
function place(el,item){
  Object.assign(el.style,{left:item.x+"px",top:item.y+"px",width:item.w+"px",height:item.type==="image"?item.h+"px":"auto"});
  if(item.type==="text")Object.assign(el.style,{fontFamily:fonts[item.font],fontSize:item.size+"px",color:item.color});
}
function drag(button,el,item,resize){
  button.onpointerdown=event=>{
    if(event.button!==0)return;
    event.preventDefault();
    remember();
    button.setPointerCapture(event.pointerId);
    const start={...item,px:event.clientX,py:event.clientY};
    button.onpointermove=pointer=>{
      const dx=(pointer.clientX-start.px)/scale(), dy=(pointer.clientY-start.py)/scale();
      if(resize){
        item.w=Math.round(limit(start.w+dx,65,width-item.x));
        if(item.type==="image")item.h=Math.round(limit(start.h+dy,65,height-item.y));
        if(item.type==="text") item.size=Math.round(limit(start.size*(item.w/start.w),18,175));
      }else{
        item.x=Math.round(limit(start.x+dx,0,width-item.w));
        item.y=Math.round(limit(start.y+dy,0,height-el.offsetHeight));
      }
      place(el,item);
      if(item.type==="text" && resize && el.offsetHeight>height-item.y){
        while(el.offsetHeight>height-item.y && item.size>18){item.size--;place(el,item);}
        item.y=Math.min(item.y,Math.max(0,height-el.offsetHeight));place(el,item);
      }
      if(item.type==="text")$("size").value=item.size;
    };
    button.onlostpointercapture=()=>button.onpointermove=null;
  };
}
function fitText(el,item){
  if(item.type!=="text")return;
  while(el.offsetHeight>height && item.size>18){item.size--;place(el,item);}
  item.y=Math.min(item.y,Math.max(0,height-el.offsetHeight));place(el,item);
}
function draw(target,editable){
  target.replaceChildren();
  target.style.background=current().background;
  current().layers.forEach((item,n)=>{
    const el=document.createElement("div");
    el.className="layer";
    place(el,item);
    if(item.type==="image"){
      const img=new Image();img.src=item.src;img.alt="";el.append(img);
    }else{
      const copy=document.createElement("div");copy.className="copy";copy.textContent=item.text;
      if(editable){
        copy.contentEditable="plaintext-only";
        copy.setAttribute("aria-label", "문구 "+(n+1));
        let before=false;
        copy.onfocus=()=>select(n);
        copy.onbeforeinput=()=>{if(!before){remember();before=true;}};
        copy.onblur=()=>before=false;
        copy.oninput=()=>{
          const previous=item.text;
          item.text=copy.innerText.slice(0,1000);
          if(copy.innerText.length>1000 || (el.offsetHeight>height && item.size===18)){
            item.text=previous;copy.textContent=previous;
          }
          fitText(el,item);
          $("size").value=item.size;
        };
      }
      el.append(copy);
    }
    if(editable){
      el.onclick=()=>select(n);
      for(const [type,name] of [["move","상자 이동"],["resize","상자 크기"]]){
        const button=document.createElement("button");button.className="grip "+type;button.setAttribute("aria-label",name);
        el.append(button);drag(button,el,item,type==="resize");
      }
    }
    target.append(el);
    if(editable)fitText(el,item);
  });
}
function show(selection=-1){
  draw($("card"),true);select(selection);
  $("page").value=(index+1)+" / 4";
  $("prev").disabled=$("earlier").disabled=index===0;
  $("next").disabled=$("later").disabled=index===3;
  $("articleTitle").value=doc.title;$("articleUrl").value=doc.url;
  $("background").value=current().background;
  $("flatHelp").hidden=!current().flat;
}
function reorder(step){
  remember();
  const next=index+step;
  [doc.cards[index],doc.cards[next]]=[doc.cards[next],doc.cards[index]];
  index=next;show();
}
function run(action){return async()=>{try{await action();}catch(error){status(error.message);}}}
async function reload(){
  const result=await api("state");
  if(!result.state){status("저장된 카드가 없습니다.");return;}
  doc=result.state;index=0;history.length=0;$("undo").disabled=true;show();status("저장본을 불러왔습니다.");
}
new ResizeObserver(()=>{$("card").style.transform="scale("+scale()+")";}).observe($("viewport"));
$("prev").onclick=()=>{index--;show();};$("next").onclick=()=>{index++;show();};
$("earlier").onclick=()=>reorder(-1);$("later").onclick=()=>reorder(1);
$("load").onclick=run(async()=>{
  const result=await api("seed");
  remember();doc=result.state;index=0;show();status("기존 세로 카드를 인스타그램 피드 4:5 편집 영역으로 옮겼습니다.");
});
$("new").onclick=()=>{remember();doc=fresh();index=0;show();};
$("undo").disabled=true;
$("undo").onclick=()=>{({doc,index}=history.pop());$("undo").disabled=!history.length;show();};
for(const [id,key] of [["articleTitle","title"],["articleUrl","url"]]){
  $(id).onchange=()=>{remember();doc[key]=$(id).value.trim();};
}
$("background").onchange=()=>{remember();current().background=$("background").value;show(chosen);};
for(const key of ["font","size","color"]){
  $(key).onchange=()=>{
    if(layer()?.type!=="text")return;
    remember();layer()[key]=key==="size"?limit(Number($(key).value)||18,18,175):$(key).value;show(chosen);
  };
}
$("addText").onclick=()=>{
  if(current().layers.length>=24){status("카드당 상자는 24개까지 추가할 수 있습니다.");return;}
  remember();current().layers.push(text("새 문구",470));show(current().layers.length-1);
};
$("remove").onclick=()=>{if(chosen<0)return;remember();current().layers.splice(chosen,1);show();};
for(const id of ["addImage","flatImage"])$(id).onclick=()=>{fileMode=id;$("imageFile").click();};
$("imageFile").onchange=run(async()=>{
  const file=$("imageFile").files[0];$("imageFile").value="";
  if(!file)return;
  if(!/^image\/(png|jpeg|webp)$/.test(file.type)||file.size>15_000_000)throw Error("15MB 이하의 PNG, JPEG, WebP를 선택하세요.");
  const target=current(), selected=layer(), mode=fileMode;
  const image=await createImageBitmap(file);
  const ratio=Math.min(1,width/image.width,height/image.height);
  const canvas=document.createElement("canvas");
  canvas.width=Math.max(1,Math.round(image.width*ratio));canvas.height=Math.max(1,Math.round(image.height*ratio));
  canvas.getContext("2d").drawImage(image,0,0,canvas.width,canvas.height);image.close();
  const {ref}=await api("image","POST",{data:canvas.toDataURL("image/webp",.88)});
  if(!doc.cards.includes(target))return;
  remember();
  const item={type:"image",src:ref,x:0,y:0,w:width,h:height};
  if(mode==="flatImage"){target.flat=true;target.layers.unshift(item);}
  else if(selected?.type==="image" && target.layers.includes(selected))selected.src=ref;
  else {
    if(target.layers.length>=24)throw Error("카드당 상자는 24개까지 추가할 수 있습니다.");
    Object.assign(item,{x:120,y:380,w:840,h:630});target.layers.push(item);
  }
  show();
});
$("save").onclick=run(async()=>{
  if(doc.url && !/^https?:\/\//i.test(doc.url))throw Error("원문 주소는 http 또는 https로 입력하세요.");
  await api("state","PUT",{state:doc});status("편집 내용을 저장했습니다.");
});
$("reload").onclick=run(reload);
$("delete").onclick=run(async()=>{
  if(!confirm("저장한 카드 작업을 삭제할까요?"))return;
  await api("state","DELETE");doc=fresh();index=0;history.length=0;$("undo").disabled=true;show();status("저장본을 삭제했습니다.");
});
$("logout").onclick=run(async()=>{await api("logout","POST");location.reload();});
$("png").onclick=run(async()=>{
  const target=document.createElement("div");target.className="export-card";document.body.append(target);
  const exportIndex=index;
  const button=$("png");button.disabled=true;
  try{
    draw(target,false);
    await Promise.all([...target.querySelectorAll("img")].map(img=>img.decode()));
    await document.fonts.ready;
    const canvas=await html2canvas(target,{scale:1,width,height});
    const data=canvas.toDataURL("image/png");
    await api("png","POST",{data});
    const anchor=document.createElement("a");anchor.href=data;anchor.download="dongne-feed-"+(exportIndex+1)+".png";anchor.click();
    status("1080 × 1350 PNG를 저장하고 내려받았습니다.");
  }finally{target.remove();button.disabled=false;}
});
show();
const main=document.querySelector("main");
main.inert=true;
run(reload)().finally(()=>{main.inert=false;});
