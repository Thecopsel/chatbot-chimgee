import { normalize } from './bot.js';
const positive = /^(?:tiim|tiim ee|tegii|tegye|yes|ilgeey|ilgeeh)$/;
export function requestFlow(message, history) {
 const q=normalize(message),previous=history.findLast(x=>x.role==='assistant')?.flow;
 const make=(reply,flow,extra={})=>({mode:'local',responseVersion:5,kind:'request_flow',topicId:'orders-1',suggestions:[],reply,...(flow?{flow}:{}),...extra});
 if(previous?.kind!=='order' && !/^(?:zahialga ogoh|zahialga ogmoor baina|zahialya|zahialay|zahialga hiiy|zahialga hiiye)$/.test(q))return null;
 if(/^(?:bolih|bolyo|tsutslah|cancel)$/.test(q))return make('Хүсэлтээ зогсоолоо. Өөр юугаар туслах вэ?');
 const flow=previous || {kind:'order',step:'product',data:{}};
 if(!previous)return make('Аль загварыг авах вэ? Нэр эсвэл кодыг бичээрэй. Энэ хүсэлт ажилтан батлахаас өмнө захиалга болж батлагдахгүй.',flow);
 const data={...flow.data}; const value=message.trim().slice(0,160);
 const next=(step,reply)=>make(reply,{kind:'order',step,data});
 switch(flow.step){
  case 'product': if(value.length<2)return make('Загварын нэр эсвэл кодыг бичээрэй.',flow);data.product=value;return next('variant','Өнгө, размерын хүсэлтээ бичээрэй. Размер тодорхойгүй бол хэмжээсээ бичиж болно.');
  case 'variant': data.variant=value;return next('quantity','Хэдэн ширхэг авах вэ?');
  case 'quantity':{const n=Number(q);if(!Number.isInteger(n)||n<1||n>50)return make('Тоо ширхгээ 1–50 хооронд тоогоор бичээрэй.',flow);data.quantity=String(n);return next('name','Хүсэлтээ ямар нэрээр бүртгүүлэх вэ?');}
  case 'name':if(value.length<2)return make('Холбоо барих нэрээ бичээрэй.',flow);data.name=value;return next('phone','Холбоо барих утсаа бичээрэй.');
  case 'phone':{const phone=message.replace(/\D/g,'').replace(/^976(?=\d{8}$)/,'');if(!/^[5-9]\d{7}$/.test(phone))return make('8 оронтой Монгол утасны дугаар бичээрэй.',flow);data.phone=phone;return next('delivery','Дэлгүүрээс авах уу, хүргүүлэх үү?');}
  case 'delivery':if(/hurg|delivery/.test(q)){data.delivery='Хүргүүлэх';return next('address','Хүргүүлэх дүүрэг/аймаг, хороогоо бичээрэй. Нарийн хаягийг ажилтантай баталгаажуулна.');}if(!/avah|delguur|pickup/.test(q))return make('“Дэлгүүрээс авах” эсвэл “Хүргүүлэх” гэж бичээрэй.',flow);data.delivery='Дэлгүүрээс авах';break;
  case 'address':data.area=value;break;
  case 'confirm':if(!positive.test(q))return make('Илгээх бол “тийм”, болих бол “болих” гэж бичээрэй.',flow);return make('Хүсэлтийг бүртгэж байна.',null,{serviceAction:{type:'order_request',data},requestHandover:true});
  default:return null;
 }
 return next('confirm',`${data.product} · ${data.variant} · ${data.quantity} ш\n${data.name} · ${data.phone}\n${data.delivery}${data.area?' · '+data.area:''}\n\nЭнэ мэдээллээр хүсэлт илгээх үү?`);
}
