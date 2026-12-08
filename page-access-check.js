// Owner-only read-only audit. Never request message text, participants or attachments.
export async function checkPageAccess(env,pageId,profileId,fetcher=fetch.bind(globalThis)){
 const base={privateMessageTextRead:false,privateParticipantsRead:false};
 if(!env.META_PAGE_ACCESS_TOKEN||!env.META_APP_SECRET)return {...base,state:'missing_credentials'};
 const version=env.META_GRAPH_VERSION||'v23.0';if(!/^v\d+\.\d+$/.test(version))return {...base,state:'invalid_graph_version'};
 const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(env.META_APP_SECRET),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const proof=[...new Uint8Array(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(env.META_PAGE_ACCESS_TOKEN)))].map(n=>n.toString(16).padStart(2,'0')).join('');
 const get=async(path,fields,limit)=>{
  const url=new URL('https://graph.facebook.com/'+version+'/'+path);url.searchParams.set('fields',fields);url.searchParams.set('appsecret_proof',proof);if(limit)url.searchParams.set('limit',String(limit));
  try{const response=await fetcher(url,{headers:{Authorization:'Bearer '+env.META_PAGE_ACCESS_TOKEN},signal:AbortSignal.timeout(8000)});const data=await response.json();if(!response.ok||data.error)return {state:'rejected',httpStatus:response.status,...(Number.isInteger(data.error?.code)?{metaCode:data.error.code}:{}),...(Number.isInteger(data.error?.error_subcode)?{metaSubcode:data.error.error_subcode}:{})};return {state:'available',httpStatus:response.status,data};}catch{return {state:'unavailable'};}
 };
 const safe=r=>{const{data,...summary}=r;return summary;};
 const fields=data=>Object.fromEntries(['id','name','link','about','website','phone','location','hours'].filter(k=>data?.[k]!==undefined).map(k=>[k,data[k]]));
 const identity=await get('me','id,name,link');
 if(identity.state!=='available')return {...base,state:'credentials_unavailable',identity:safe(identity)};
 const matches=identity.data.id===pageId;
 if(!matches)return {...base,state:'page_mismatch',connectedPage:fields(identity.data)};
 const details=await get(pageId,'about,website,phone,location,hours');
 const requested=await get(profileId,'id,name,link');
 const apps=await get(pageId+'/subscribed_apps','id,name,subscribed_fields',25);
 const subscribedApps=apps.state==='available'&&Array.isArray(apps.data?.data)?{state:'available',httpStatus:apps.httpStatus,apps:apps.data.data.slice(0,25).map(a=>({name:typeof a.name==='string'?a.name:'',fields:Array.isArray(a.subscribed_fields)?a.subscribed_fields.filter(f=>typeof f==='string'):[]})),partial:Boolean(apps.data.paging?.next)}:apps.state==='available'?{state:'invalid_provider_response',httpStatus:apps.httpStatus}:safe(apps);
 const inbox=await get(pageId+'/conversations','id',1);
 let messages={state:'not_checked'};
 const id=inbox.data?.data?.[0]?.id;
 if(inbox.state==='available'&&typeof id==='string'&&/^[A-Za-z0-9:_-]{1,200}$/.test(id))messages=safe(await get(encodeURIComponent(id)+'/messages','id',1));
 return {...base,state:'checked',connectedPage:{...fields(identity.data),...(details.state==='available'?fields(details.data):{})},publicDetails:safe(details),requestedProfile:{...safe(requested),...(requested.state==='available'?{...fields(requested.data),matchesConnectedPage:requested.data.id===pageId}:{})},subscribedApps,privateAccess:{conversationList:safe(inbox),messageMetadata:messages},note:'Only conversation/message IDs were requested transiently to test endpoints. No conversation/message IDs, customer text, participants or attachments are returned or stored.'};
}
