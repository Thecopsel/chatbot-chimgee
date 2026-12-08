// Deterministic presentation only: no AI, factual rewriting, rounding or truncation.
export function formatText(value,{compact=false}={}){
 if(typeof value!=='string')return value;
 let text=value.replace(/\r\n?/g,'\n').replace(/[\u00a0\u202f]/g,' ').replace(/[\u200b\ufeff]/g,'');
 text=text.replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g,(_,label,url)=>/static\.xx\.fbcdn\.net\/images\/emoji\.php/.test(url)?label:label===url?url:label+'\n'+url);
 let marker='\ue000LINK';while(text.includes(marker))marker+='X';
 const urls=[];text=text.replace(/https?:\/\/[^\s<>]+/gi,url=>marker+(urls.push(url)-1)+'\ue001');
 text=text.replace(/\*\*([^\n]+?)\*\*/g,'$1').replace(/^\s*#{1,6}\s+/gm,'');
 text=text.split('\n').map(line=>line.replace(/[^\S\n]+/g,' ').trim().replace(/ +([,;:!?])/g,'$1').replace(/([,:;!?])(?=\S)/g,(match,mark,offset,line)=>/[,:;!?\)\]”’»}]/.test(line[offset+1]||'')||mark!==':'&&/["']/.test(line[offset+1]||'')||/\d/.test(line[offset-1]||'')&&/\d/.test(line[offset+1]||'')?mark:mark+' ')).join('\n');
 text=text.replace(new RegExp('([^\n]) *('+marker+'\\d+\ue001)(?=\n|$)','g'),'$1\n$2');
 text=text.replace(/\n{3,}/g,'\n\n').trim();
 if(compact)text=text.replace(/\n\n/g,'\n');
 return text.replace(new RegExp(marker+'(\\d+)\ue001','g'),(_,i)=>urls[Number(i)]);
}
export function presentReply(result){
 if(!result||typeof result.reply!=='string')return result;
 const compact=result.kind!=='followup'&&(result.detailOffered===true||result.reply.length<=350);
 const reply=formatText(result.reply,{compact});return reply===result.reply?result:{...result,reply};
}
