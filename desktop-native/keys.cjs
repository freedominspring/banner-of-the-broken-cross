const names={8:'Backspace',9:'Tab',13:'Enter',16:'Shift',17:'Control',18:'Alt',27:'Escape',32:'Space',33:'PageUp',34:'PageDown',35:'End',36:'Home',37:'Left',38:'Up',39:'Right',40:'Down',45:'Insert',46:'Delete',186:';',187:'=',188:',',189:'-',190:'.',191:'/',192:'`',219:'[',220:'\\',221:']',222:"'"};
function keyName(vk){if(vk>=112&&vk<=135)return `F${vk-111}`;if(vk>=96&&vk<=105)return String(vk-96);return names[vk]??((vk>=48&&vk<=90)?String.fromCharCode(vk):null);}
function signed16(v){return (v<<16)>>16;}
// All native mouse messages are packed in signed client coordinates.
function mousePoint(lp,dpi){return {x:Math.round(signed16(lp)/dpi),y:Math.round(signed16(lp>>16)/dpi)};}
module.exports={keyName,signed16,mousePoint};
