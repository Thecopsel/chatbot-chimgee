// Curated Mongolian retail spellings. These are language examples, not mined private chats.
export const wordVariants={
 vnee:'unee',vniin:'uniin',vnii:'unii',untei:'unetei',ymar:'yamar',
 bdg:'baidag',bdgiin:'baidag',baigaan:'baigaa',bga:'baigaa',bgaa:'baigaa',bain:'baina',
 yvuul:'yavuul',yvuulaach:'yavuulaach',yvuulah:'yavuulah',yvuulahuu:'yavuulah uu',
 hvrgelttai:'hurgelttai',hvrgeltiin:'hurgeltiin',hvsegt:'husnegt',hvsgt:'husnegt',
 ogye:'ogye',oge:'ogye',ugii:'ogii',avii:'avii',avya:'avya',avmaar:'avmaar',
};
export const joinedPhrases=[
 'haana baidag ve','haana baidag be','haana baidag','haana ve','haaguur baidag',
 'hayag yavuulaach','hayag ogooch','hayag heleech','hayag haana','dugaar ogooch','dugaar heleech','utas ogooch','utas heleech','utas yavuulaach',
 'ajillah tsag','ajliin tsag','tsagiin huvaari','uniin medeelel','une hed ve','ene hed ve','belen baina uu','belen bainuu','belen bnu',
 'hemjeenii husnegt','razmeriin husnegt','zahialga oge','zahialga ogye','zahialga ogii','zahialga ogoh','avmaar baina','ene avii','eniig avya',
 'hurgelt hiih uu','hurgelt hiideg uu','hurgej ogoh uu','butsaalt yaadag ve','butsaaj boloh uu','solij boloh uu',
 ...['belen','neelttei','ajillah','hurgelttei','hurgelttai','soliulah','solih','avah','zahialah'].flatMap(root=>['uu','yu','yuu'].map(p=>root+' '+p))
];
