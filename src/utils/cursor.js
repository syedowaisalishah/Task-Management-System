const base64url = require('base64url');


function encodeCursor(obj){
return base64url.encode(JSON.stringify(obj));
}
function decodeCursor(str){
try{
return JSON.parse(base64url.decode(str));
}catch(e){
return null;
}
}
module.exports = { encodeCursor, decodeCursor };