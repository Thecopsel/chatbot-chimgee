import {publicStore} from './data/shop.js';
import {normalize} from './language.js';
// Short, explicit conversational turns. Never invent employee actions or product facts.
export function conversationReply(message,history=[]){
 const q=normalize(message),last=history.findLast(t=>t.role==='assistant');
 const result=(reply,extra={})=>({mode:'local',responseVersion:8,kind:'conversation',reply,suggestions:[],...extra});
 if(/^(?:hun baina uu|ajiltan baina uu)$/.test(q))return result(`Би автомат туслах. Чимгээтэй ${publicStore().phone} дугаараар холбогдож болно.`);
 if(/^(?:bnu|baina uu|huuye|heeey|huntei yarij baina uu)$/.test(q))return result('Байна аа. Би Chimeg Fashion-ийн автомат туслах. Асуултаа бичээрэй.');
 if(/^(?:oilgosongui|oilgohgui(?: baina)?|yu gesen ug ve|buruu oilgoloo|tiim bish(?: ee)?|bishee|dahin tailbarla)$/.test(q)){
  if(last?.flow?.kind==='recommend'){
   const prompts={who:'Та эмэгтэй, эрэгтэй эсвэл хүүхдийн загвар хайж байна уу?',occasion:'Өдөр тутамд өмсөх үү, эсвэл баяр ёслолд зориулж байна уу?',budget:'Хувцас авахад ойролцоогоор хэдэн төгрөг зарцуулахаар төлөвлөж байна вэ?',style:'Даруухан загвар уу, эсвэл гоёлын хийц илүү таалагдах вэ?'};
   if(prompts[last.flow.step])return result(prompts[last.flow.step],{flow:last.flow});
  }
  if(last?.topicId?.startsWith('product:'))return result(`${last.topicId.slice(8)}-ийн үнэ, размер эсвэл захиалах алхмын алийг нь тодруулах вэ?`,{topicId:last.topicId});
  return result('Ойлголоо, тодруулъя. Аль хэсгийг нь тайлбарлах вэ?');
 }
 if(/^(?:za|zaa|ok|okay|oilgoloo|oilgomjtoi)$/.test(q)&&last&&(!last.flow||last.flow.step==='result'))return result('Ойлголоо. Хэрэгтэй зүйл байвал бичээрэй. 😊',{kind:'acknowledgement'});
 if(/^(?:uur|oor) (?:zagvar|songolt)(?: har|uz|baina|bnu|baihuu|haray|uzey|harii)?/.test(q)&&last?.topicId?.startsWith('product:'))return {mode:'local',responseVersion:8,kind:'shopping_dialog',reply:'Тэгье, өөр загвар харъя. Өдөр тутмын эсвэл баярынх уу?',suggestions:[],flow:{kind:'recommend',step:'occasion',data:{}}};
 return null;
}
