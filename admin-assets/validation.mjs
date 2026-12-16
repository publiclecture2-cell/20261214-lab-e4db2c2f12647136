const media = /^\/(?:admin\/api\/seed-image\/card-[1-4]\.png|admin\/api\/media\/[a-f0-9]{64})$/;
const color = value => typeof value==="string" && /^#[0-9a-f]{6}$/i.test(value);
const integer = (value,min,max)=>Number.isInteger(value)&&value>=min&&value<=max;
export function validState(state){
  if(!state || typeof state.title!=="string" || state.title.length>400 ||
     typeof state.url!=="string" || state.url.length>1500 || (state.url && !/^https?:\/\/[^\s]+$/i.test(state.url)) ||
     !Array.isArray(state.cards) || state.cards.length!==4)return false;
  return state.cards.every(card=>card && color(card.background) && Array.isArray(card.layers) &&
    card.layers.length<=24 && card.layers.every(item=>item &&
      integer(item.x,0,1080) && integer(item.y,0,1350) && integer(item.w,65,1080-item.x) &&
      (item.type==="image" ? integer(item.h,65,1350-item.y) && typeof item.src==="string" && media.test(item.src) :
       item.type==="text" && typeof item.text==="string" && item.text.length<=1000 &&
       integer(item.size,18,175) && color(item.color) && ["sans","serif"].includes(item.font))));
}
