"use client";
import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type RequestRow = {
  id: string; request_no: number; item_name: string; quantity: number; unit: string;
  needed_by: string | null; priority: string; status: string; notes: string | null;
  manager_note: string | null; created_at: string; requester_email: string;
};
const labels: Record<string,string> = {
  new: "جديد", in_progress: "قيد التنفيذ", ordered: "تم الطلب", delayed: "متأخر", cancelled: "ملغي"
};
const priorities: Record<string,string> = { normal: "عادي", urgent: "عاجل" };

export default function Home() {
  const supabase = useMemo(() => createClient(), []);
  const [session, setSession] = useState<any>(null);
  const [profile, setProfile] = useState<any>(null);
  const [rows, setRows] = useState<RequestRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [form, setForm] = useState({item_name:"", quantity:"1", unit:"حبة", needed_by:"", priority:"normal", notes:""});
  const [filter, setFilter] = useState("all");

  async function load(user = session?.user) {
    if (!user) return;
    const { data: p } = await supabase.from("profiles").select("*").eq("id", user.id).single();
    setProfile(p);
    const { data, error } = await supabase.from("purchase_requests").select("*").order("created_at", {ascending:false});
    if (error) setMessage("تعذر تحميل الطلبات: " + error.message);
    else setRows((data || []) as RequestRow[]);
    setLoading(false);
  }
  useEffect(() => {
    supabase.auth.getSession().then(({data}) => {
      setSession(data.session);
      if (data.session) load(data.session.user); else setLoading(false);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(s); if (s) { setLoading(true); setTimeout(() => load(s.user), 0); } else { setProfile(null); setRows([]); setLoading(false); }
    });
    return () => listener.subscription.unsubscribe();
  }, [supabase]);
  useEffect(() => {
    if (!session) return;
    const channel = supabase.channel("purchase-requests-live")
      .on("postgres_changes", {event:"*", schema:"public", table:"purchase_requests"}, () => load())
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [session, supabase]);

  async function signIn(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setMessage("");
    const {error} = await supabase.auth.signInWithPassword({email, password});
    setMessage(error ? error.message : "تم تسجيل الدخول");
    setBusy(false);
  }
  async function signOut() { await supabase.auth.signOut(); }
  async function createRequest(e: React.FormEvent) {
    e.preventDefault(); if (!session) return;
    setBusy(true); setMessage("");
    const {data: created, error} = await supabase.from("purchase_requests").insert({
      item_name: form.item_name.trim(), quantity: Number(form.quantity), unit: form.unit,
      needed_by: form.needed_by || null, priority: form.priority, notes: form.notes || null,
      requester_email: session.user.email
    }).select("id").single();
    if (error) setMessage("لم يتم حفظ الطلب: " + error.message);
    else { setForm({item_name:"",quantity:"1",unit:"حبة",needed_by:"",priority:"normal",notes:""}); setMessage("تم حفظ الطلب.");
      try {
        const response = await fetch("/api/notifications", {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({ requestId: String(created.id) })
        });
        setMessage(response.ok
          ? "تم حفظ الطلب وإرسال إشعار تجريبي للمستودع."
          : "تم حفظ الطلب، لكن تعذر إرسال الإشعار.");
      } catch {
        setMessage("تم حفظ الطلب، لكن تعذر إرسال الإشعار.");
      }
      await load(); }
    setBusy(false);
  }
  async function updateRequest(id: string, patch: Partial<RequestRow>) {
    setBusy(true); setMessage("");
    const {error} = await supabase.from("purchase_requests").update(patch).eq("id",id);
    setMessage(error ? "تعذر تحديث الطلب: "+error.message : "تم تحديث الطلب.");
    await load(); setBusy(false);
  }
  const isManager = profile?.role === "manager";
  const filtered = rows.filter(r => filter === "all" || r.status === filter);
  const counts = {all:rows.length, open:rows.filter(r=>["new","in_progress","delayed"].includes(r.status)).length, ordered:rows.filter(r=>r.status==="ordered").length};

  if (loading) return <main className="shell"><p>جاري تحميل النظام...</p></main>;
  if (!session) return <main className="login shell">
    <div className="brand"><div className="esan-logo" role="img" aria-label="ESAN"></div><div><h1>Warehouse Requests</h1><p>نظام طلبات شراء المستودع</p></div></div>
    <section className="panel login-panel"><h2>تسجيل الدخول</h2><p className="muted">الدخول مخصص للمستخدمين المعتمدين فقط.</p>
      <form onSubmit={signIn} className="stack">
        <label>البريد الإلكتروني<input type="email" required value={email} onChange={e=>setEmail(e.target.value)} /></label>
        <label>كلمة المرور<input type="password" required value={password} onChange={e=>setPassword(e.target.value)} /></label>
        <button disabled={busy}>{busy?"يرجى الانتظار...":"دخول"}</button>
      </form>{message && <p className="notice">{message}</p>}
    </section>
  </main>;

  return <main className="shell">
    <header className="topbar"><div className="brand"><div className="esan-logo" role="img" aria-label="ESAN"></div><div><h1>Warehouse Requests</h1><p>نظام طلبات شراء المستودع</p></div></div>
      <div className="user"><span>{session.user.email}<small>{isManager?"المدير":"مقدمة الطلب"}</small></span><button className="secondary" onClick={signOut}>خروج</button></div>
    </header>
    <div className="dashboard-layout">
      <aside className="sidebar">
        <div className="sidebar-brand">
          <div className="esan-logo" role="img" aria-label="ESAN"></div>
          <div><strong>ESAN</strong><small>Warehouse System</small></div>
        </div>
        <p className="sidebar-caption">القائمة الرئيسية</p>
        <nav className="sidebar-nav">
          <a className="sidebar-link active" href="#dashboard">⌂ <span>الرئيسية</span></a>
          {!isManager && <a className="sidebar-link" href="#new-request">＋ <span>إنشاء طلب</span></a>}
          <a className="sidebar-link" href="#requests">▤ <span>الطلبات</span></a>
        </nav>
        <div className="sidebar-footer">ESAN · نظام داخلي</div>
      </aside>
      <div className="dashboard-content">
    <section id="dashboard" className="welcome"><div><h2>مرحباً بك</h2><p>تابع طلبات المستودع من مكان واحد.</p></div><span className="live">● متصل مباشرة</span></section>
    <section className="stats">
      <div className="stat"><span>كل الطلبات</span><strong>{counts.all}</strong></div>
      <div className="stat"><span>تحتاج متابعة</span><strong>{counts.open}</strong></div>
      <div className="stat"><span>تم الطلب</span><strong>{counts.ordered}</strong></div>
    </section>
    {!isManager && <section id="new-request" className="panel"><h2>إنشاء طلب شراء</h2>
      <form onSubmit={createRequest} className="form-grid">
        <label>اسم الصنف *<input required value={form.item_name} onChange={e=>setForm({...form,item_name:e.target.value})} placeholder="مثال: أكياس تغليف" /></label>
        <label>الكمية *<input required type="number" min="1" value={form.quantity} onChange={e=>setForm({...form,quantity:e.target.value})}/></label>
        <label>الوحدة<input value={form.unit} onChange={e=>setForm({...form,unit:e.target.value})}/></label>
        <label>تاريخ الحاجة<input type="date" value={form.needed_by} onChange={e=>setForm({...form,needed_by:e.target.value})}/></label>
        <label>الأولوية<select value={form.priority} onChange={e=>setForm({...form,priority:e.target.value})}><option value="normal">عادي</option><option value="urgent">عاجل</option></select></label>
        <label className="wide">ملاحظات<textarea value={form.notes} onChange={e=>setForm({...form,notes:e.target.value})} placeholder="تفاصيل إضافية..." /></label>
        <div className="wide"><button disabled={busy}>{busy?"جارٍ الإرسال...":"إرسال الطلب"}</button></div>
      </form>
    </section>}
    <section id="requests" className="panel"><div className="section-head"><h2>{isManager?"الطلبات الواردة":"متابعة طلباتي"}</h2>
      <select value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">كل الحالات</option><option value="new">جديد</option><option value="in_progress">قيد التنفيذ</option><option value="ordered">تم الطلب</option><option value="delayed">متأخر</option><option value="cancelled">ملغي</option></select>
    </div>
    {filtered.length===0 ? <p className="empty">لا توجد طلبات في هذا العرض.</p> : <div className="request-list">{filtered.map(r=><article className="request" key={r.id}>
      <div className="request-head"><div><span className="request-no">WR-{String(r.request_no).padStart(4,"0")}</span><h3>{r.item_name}</h3></div><span className={"status "+r.status}>{labels[r.status]||r.status}</span></div>
      <div className="details"><span>الكمية: <b>{r.quantity} {r.unit}</b></span><span>الأولوية: <b>{priorities[r.priority]}</b></span><span>تاريخ الطلب: <b>{new Date(r.created_at).toLocaleDateString("ar-SA")}</b></span>{r.needed_by&&<span>مطلوب قبل: <b>{new Date(r.needed_by).toLocaleDateString("ar-SA")}</b></span>}</div>
      {r.notes&&<p className="note">ملاحظات الطلب: {r.notes}</p>}{r.manager_note&&<p className="note">رد المدير: {r.manager_note}</p>}
      {isManager&&<div className="manager-actions"><label>تحديث الحالة<select value={r.status} disabled={busy} onChange={e=>updateRequest(r.id,{status:e.target.value})}><option value="new">جديد</option><option value="in_progress">قيد التنفيذ</option><option value="ordered">تم الطلب</option><option value="delayed">متأخر</option><option value="cancelled">ملغي</option></select></label>
        <label>ملاحظة المدير<input defaultValue={r.manager_note||""} placeholder="أضف توضيحاً..." onBlur={e=>{if(e.target.value!==(r.manager_note||"")) updateRequest(r.id,{manager_note:e.target.value});}} /></label>
        <a className="whatsapp" target="_blank" rel="noreferrer" href={`https://wa.me/${process.env.NEXT_PUBLIC_WHATSAPP_MANAGER_NUMBER||""}?text=${encodeURIComponent("متابعة طلب "+`WR-${String(r.request_no).padStart(4,"0")}`+" - "+r.item_name+"، الحالة: "+(labels[r.status]||r.status))}`}>فتح واتساب برسالة جاهزة</a>
      </div>}
    </article>)}</div>}
    </section>
    {message&&<p className="notice">{message}</p>}
    <footer>Warehouse Requests · النسخة الأولى</footer>
      </div>
    </div>
  </main>;
}
