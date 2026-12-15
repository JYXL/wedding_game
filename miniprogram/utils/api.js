const {API_BASE}=require('./config');
function request(path,method='GET',data,token=''){
  return new Promise((resolve,reject)=>wx.request({url:API_BASE.replace(/\/$/,'')+path,method,data,timeout:10000,header:{'content-type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},success:r=>{if(r.statusCode>=200&&r.statusCode<300)resolve(r.data);else reject(Object.assign(new Error(r.data?.error||'请求失败'),{status:r.statusCode}))},fail:e=>reject(new Error(e.errMsg||'网络异常'))}));
}
function absolute(path){return path?API_BASE.replace(/\/$/,'')+path:''}
module.exports={request,absolute};
