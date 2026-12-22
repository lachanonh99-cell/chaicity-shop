(()=>{
const cfg=window.CC_CONFIG||{};
if(!cfg.url||!cfg.anonKey||!window.supabase)return;
const db=supabase.createClient(cfg.url,cfg.anonKey),BUCKET='product-images';
const base=products.filter(p=>p.adminOnly);
let rows=[],editing=null,busy=false;
const label={available:'พร้อมขาย',sold:'ขายแล้ว',hidden:'ซ่อนสินค้า'};
const view=r=>({id:r.code,title:r.title,desc:r.description,game:r.game,price:Number(r.price),currency:'LAK',category:'แนะนำ',tag:r.status==='sold'?'ขายแล้ว':'NEW',status:r.status,level:1,img:r.image_url});
async function sync(){
  const {data,error}=await db.from('products').select('*').order('created_at',{ascending:false});
  if(error)return toast('โหลดสินค้าไม่สำเร็จ');
  rows=data;
  products=[...data.filter(r=>r.status!=='hidden').map(view),...base];
  renderProducts();renderCart();renderAdmin();
  if($('detail').classList.contains('active')&&selectedProduct){
    if(products.some(p=>p.id===selectedProduct.id))openProduct(selectedProduct.id);else showPage('market');
  }
}
const oldAdd=addCart;
addCart=id=>products.find(p=>p.id===id)?.status==='sold'?toast('สินค้านี้ขายแล้ว'):oldAdd(id);
const oldCheckout=checkout;
checkout=()=>{cart=cart.filter(id=>products.some(p=>p.id===id&&p.status!=='sold'));save('cc_cart',cart);renderCart();oldCheckout()};
const oldRender=renderAdmin;
renderAdmin=()=>{
  oldRender();if(!adminVerified)return;
  $('adminProducts').innerHTML=rows.map(r=>`<div class="listrow"><span>${r.title}<br>${r.code} · ${label[r.status]}</span><span><button class="btn dark" onclick="editProduct('${r.code}')">แก้ไข</button> <button class="btn dark" onclick="deleteProduct('${r.code}')">ลบ</button></span></div>`).join('');
};
verifyAdmin=async()=>{
  const {error}=await db.auth.signInWithPassword({email:$('adminEmail').value.trim(),password:$('adminPassword').value});
  $('adminPassword').value='';
  if(error)return toast('อีเมลหรือรหัสผ่านไม่ถูกต้อง');
  const {data}=await db.rpc('is_admin');
  if(!data){await db.auth.signOut();return toast('บัญชีนี้ไม่มีสิทธิ์ Admin')}
  adminVerified=true;await sync();toast('เข้าสู่ระบบผู้ดูแลแล้ว');
};
const oldOpen=openAdmin;
openAdmin=()=>{db.auth.signOut();resetForm();oldOpen()};
function resetForm(){
  editing=null;['newTitle','newPrice','newId','newDesc','newImgFile'].forEach(i=>$(i).value='');
  $('newId').disabled=false;$('newStatus').value='available';$('saveProductBtn').textContent='เพิ่มสินค้า';
}
window.editProduct=code=>{
  const r=rows.find(x=>x.code===code);if(!r)return;editing=r;
  $('newTitle').value=r.title;$('newPrice').value=r.price;$('newId').value=r.code;$('newId').disabled=true;
  $('newDesc').value=r.description;$('newGame').value=r.game;$('newStatus').value=r.status;
  $('saveProductBtn').textContent='บันทึกการแก้ไข';$('newTitle').scrollIntoView({block:'center'});
};
const removeImage=url=>{const p=(url||'').split('/'+BUCKET+'/')[1];if(p)return db.storage.from(BUCKET).remove([p])};
addProduct=async()=>{
  if(busy)return;
  const row={code:$('newId').value.trim()||'NEW-'+Date.now().toString(36),title:$('newTitle').value.trim(),description:$('newDesc').value.trim(),game:$('newGame').value,price:Number($('newPrice').value),status:$('newStatus').value};
  const file=$('newImgFile').files[0];
  if(!row.title||!(row.price>0))return toast('กรอกชื่อและราคา');
  if(!/^[A-Za-z0-9_-]{1,40}$/.test(row.code))return toast('รหัสสินค้าใช้ได้เฉพาะ A-Z 0-9 - _');
  if(/[<>"]/.test(row.title+row.description))return toast('ห้ามใช้ < > " ในชื่อหรือรายละเอียด');
  if(!editing&&!file)return toast('กรุณาเลือกรูปสินค้า');
  if(file&&file.size>5e6)return toast('รูปใหญ่เกิน 5MB');
  busy=true;
  try{
    let path;
    if(file){
      path=Date.now()+'-'+Math.random().toString(36).slice(2);
      const up=await db.storage.from(BUCKET).upload(path,file,{contentType:file.type});
      if(up.error)return toast('อัปโหลดรูปไม่สำเร็จ: '+up.error.message);
      row.image_url=db.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
    }
    const res=editing?await db.from('products').update(row).eq('code',editing.code).select():await db.from('products').insert(row).select();
    if(res.error||!res.data.length){if(path)await db.storage.from(BUCKET).remove([path]);return toast('บันทึกไม่สำเร็จ: '+(res.error?.message||'ไม่มีสิทธิ์หรือสินค้าถูกลบแล้ว'))}
    if(editing&&file)await removeImage(editing.image_url);
    resetForm();await sync();toast('บันทึกสินค้าแล้ว');
  }finally{busy=false}
};
window.deleteProduct=async code=>{
  const r=rows.find(x=>x.code===code);
  if(!r||busy)return;
  if(!window.confirm('ลบสินค้า '+code+' ?'))return;
  const {data,error}=await db.from('products').delete().eq('code',code).select();
  if(error||!data.length)return toast('ลบไม่สำเร็จ');
  await removeImage(r.image_url);if(editing?.code===code)resetForm();await sync();toast('ลบสินค้าแล้ว');
};
db.channel('cc').on('postgres_changes',{event:'*',schema:'public',table:'catalog_version'},sync).subscribe(s=>{if(s==='SUBSCRIBED')sync()});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)sync()});
products=base;renderProducts();sync();
})();
