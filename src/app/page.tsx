"use client";
import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type Item = {
  item_name: string;
  quantity: number;
  unit: string;
};

const departments: Record<string, string> = {
  dental: "الأسنان",
  dermatology: "الجلدية",
  laser: "الليزر"
};

type RequestRow = {
  supplier_name: string | null;
  department: string | null;
  received_at: string | null;
  items: Item[] | null;
  id: string; request_no: number; item_name: string; quantity: number; unit: string;
  needed_by: string | null; priority: string; status: string; notes: string | null;
  manager_note: string | null; created_at: string; requester_email: string;
};
const labels: Record<string,string> = {
  new: "جديد", in_progress: "قيد التنفيذ", ordered: "تم الطلب", delayed: "متأخر", cancelled: "ملغي", received: "تم الاستلام"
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
  const [monthFilter, setMonthFilter] = useState("all");
  const [departmentFilter, setDepartmentFilter] = useState("all");
  const [supplier, setSupplier] = useState("");
  const [department, setDepartment] = useState("");
  const [extraItems, setExtraItems] = useState<
    {item_name:string; quantity:string; unit:string}[]
  >([]);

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
    const items = [form, ...extraItems].map(item => ({
      item_name: item.item_name.trim(),
      quantity: Number(item.quantity),
      unit: item.unit.trim()
    }));

    if (!supplier.trim() || !department || items.some(i =>
      !i.item_name || !i.unit ||
      !Number.isFinite(i.quantity) || i.quantity <= 0
    )) {
      setMessage("يرجى استكمال بيانات المورد والقسم والأصناف.");
      setBusy(false);
      return;
    }

    const {data: created, error} = await supabase.from("purchase_requests").insert({
      supplier_name: supplier.trim(),
      department,
      items,
      item_name: form.item_name.trim(), quantity: Number(form.quantity), unit: form.unit,
      needed_by: form.needed_by || null, priority: form.priority, notes: form.notes || null,
      requester_email: session.user.email
    }).select("id").single();
    if (error) setMessage("لم يتم حفظ الطلب: " + error.message);
    else { setForm({item_name:"",quantity:"1",unit:"حبة",needed_by:"",priority:"normal",notes:""}); setSupplier("");
      setDepartment("");
      setExtraItems([]);
      setMessage("تم حفظ الطلب.");
      await load(); }
    setBusy(false);
  }
  async function updateRequest(id: string, patch: Partial<RequestRow>) {
    setBusy(true); setMessage("");
    const {error} = await supabase.from("purchase_requests").update(patch).eq("id",id);
    setMessage(error ? "تعذر تحديث الطلب: "+error.message : "تم تحديث الطلب.");
    await load(); setBusy(false);
  }
  async function receiveRequest(id: string) {
    if (!window.confirm("هل تم استلام جميع أصناف هذا الطلب؟")) return;

    setBusy(true);
    setMessage("");

    try {
      const {error} = await supabase.rpc(
        "receive_purchase_request",
        {p_request_id: id}
      );

      if (error) {
        setMessage("تعذر تأكيد الاستلام: " + error.message);
      } else {
        setMessage("تم تأكيد الاستلام بنجاح.");
        await load();
      }
    } catch {
      setMessage("تعذر الاتصال بالنظام.");
    } finally {
      setBusy(false);
    }
  }

  const isManager = profile?.role === "manager";
  const isRequester = profile?.role === "requester";
  const monthKey = (date: string) =>
    new Intl.DateTimeFormat("en-CA", {
      year:"numeric",
      month:"2-digit",
      timeZone:"Asia/Riyadh"
    }).format(new Date(date));

  const visibleRows = rows.filter(r =>
    isManager || (isRequester && r.requester_email === session?.user?.email)
  );

  const months = Array.from(new Set(
    visibleRows.map(r => monthKey(r.created_at))
  )).sort().reverse();

  const filtered = visibleRows.filter(r =>
    (filter === "all" || r.status === filter) &&
    (monthFilter === "all" || monthKey(r.created_at) === monthFilter) &&
    (departmentFilter === "all" ||
      (r.department || "unknown") === departmentFilter)
  );

  const statusData = [
    {key:"new",label:"جديد",color:"#7F99A6"},
    {key:"in_progress",label:"قيد التنفيذ",color:"#D5AB65"},
    {key:"ordered",label:"تم الطلب",color:"#668BA8"},
    {key:"received",label:"تم الاستلام",color:"#619B82"},
    {key:"delayed",label:"متأخر",color:"#C77A72"},
    {key:"cancelled",label:"ملغي",color:"#A6A6A6"}
  ].map(item => ({
    ...item,
    count:filtered.filter(r=>r.status===item.key).length
  }));

  const departmentData = [
    ...Object.entries(departments)
  ].map(([key,label])=>({
    label,
    count:filtered.filter(r=>(r.department || "unknown")===key).length
  }));

  const monthlyData = [...months].reverse().map(month=>({
    label:month,
    count:filtered.filter(r=>monthKey(r.created_at)===month).length
  }));

  function renderChart(
    title:string,
    data:{label:string;count:number;color?:string}[]
  ) {
    const max = Math.max(1,...data.map(d=>d.count));

    return <div className="analytics-card">
      <h3>{title}</h3>
      {data.length === 0 && <p className="muted">لا توجد بيانات</p>}
      {data.map((d,index)=>
        <div className="chart-row" key={index}>
          <div className="chart-label">
            <span>{d.label}</span>
            <strong>{d.count}</strong>
          </div>
          <div className="chart-track">
            <div className="chart-fill" style={{
              width:(d.count/max*100)+"%",
              background:d.color || "#7F99A6"
            }}/>
          </div>
        </div>
      )}
    </div>;
  }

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
    <section className="panel">
      <div className="section-head">
        <h2>لوحة المؤشرات</h2>
        <span className="muted">Warehouse Analytics</span>
      </div>

      <div className="filters">
        <select value={monthFilter}
          onChange={e=>setMonthFilter(e.target.value)}>
          <option value="all">جميع الأشهر</option>
          {months.map(month=>
            <option key={month} value={month}>{month}</option>
          )}
        </select>

        <select value={departmentFilter}
          onChange={e=>setDepartmentFilter(e.target.value)}>
          <option value="all">جميع الأقسام</option>
          {Object.entries(departments).map(([key,label])=>
            <option key={key} value={key}>{label}</option>
          )}

        </select>

        <select value={filter}
          onChange={e=>setFilter(e.target.value)}>
          <option value="all">جميع الحالات</option>
          {statusData.map(d=>
            <option key={d.key} value={d.key}>{d.label}</option>
          )}
        </select>

        <button type="button" className="secondary"
          onClick={()=>{
            setMonthFilter("all");
            setDepartmentFilter("all");
            setFilter("all");
          }}>
          إعادة ضبط الفلاتر
        </button>
      </div>
    </section>

    <section className="stats">
      <div className="stat" style={{
        gridColumn:"1 / -1",
        background:"#E5ECEF"
      }}>
        <span>إجمالي الطلبات</span>
        <strong>{filtered.length}</strong>
      </div>

      {statusData.map(d=>
        <div className="stat" key={d.key}>
          <span>{d.label}</span>
          <strong style={{color:d.color}}>{d.count}</strong>
        </div>
      )}
    </section>

    <section className="analytics-grid">
      {renderChart("تحليل الطلبات حسب الحالة",statusData)}
      {renderChart("تحليل الطلبات حسب القسم",departmentData)}
      {renderChart("تحليل الطلبات حسب الشهر",monthlyData)}
    </section>


    {!isManager && <section id="new-request" className="panel"><h2>إنشاء طلب شراء</h2>
      <form onSubmit={createRequest} className="form-grid">
        <label>اسم المورد *
          <input required value={supplier}
            onChange={e=>setSupplier(e.target.value)}
            placeholder="اسم الشركة الموردة"/>
        </label>

        <label>القسم *
          <select required value={department}
            onChange={e=>setDepartment(e.target.value)}>
            <option value="">اختاري القسم</option>
            {Object.entries(departments).map(([key,label])=>
              <option key={key} value={key}>{label}</option>
            )}
          </select>
        </label>

        <div className="wide item-card">
          <strong>الصنف الأول</strong>
          <div className="item-fields">
        <label>اسم الصنف *<input required value={form.item_name} onChange={e=>setForm({...form,item_name:e.target.value})} placeholder="مثال: أكياس تغليف" /></label>
        <label>الكمية *<input required type="number" min="1" value={form.quantity} onChange={e=>setForm({...form,quantity:e.target.value})}/></label>
        <label>الوحدة<input value={form.unit} onChange={e=>setForm({...form,unit:e.target.value})}/></label>
        </div>
        </div>

        {extraItems.map((item,index)=>
          <div className="wide item-card" key={index}>
            <div className="item-header">
              <strong>الصنف {index+2}</strong>
              <button type="button" className="remove-item"
                onClick={()=>setExtraItems(old=>
                  old.filter((_,i)=>i!==index))}>
                حذف
              </button>
            </div>

            <div className="item-fields">
              <label>اسم الصنف *
                <input required value={item.item_name}
                  placeholder="اسم الصنف"
                  onChange={e=>setExtraItems(old=>old.map((x,i)=>
                    i===index?{...x,item_name:e.target.value}:x))}/>
              </label>

              <label>الكمية *
                <input required type="number" min="1"
                  value={item.quantity}
                  onChange={e=>setExtraItems(old=>old.map((x,i)=>
                    i===index?{...x,quantity:e.target.value}:x))}/>
              </label>

              <label>الوحدة
                <input required value={item.unit}
                  onChange={e=>setExtraItems(old=>old.map((x,i)=>
                    i===index?{...x,unit:e.target.value}:x))}/>
              </label>
            </div>
          </div>
        )}

        <div className="wide">
          <button type="button" className="add-item"
            onClick={()=>setExtraItems(old=>[
              ...old,{item_name:"",quantity:"1",unit:"حبة"}
            ])}>
            + إضافة صنف آخر
          </button>
        </div>

        <label>تاريخ الحاجة<input type="date" value={form.needed_by} onChange={e=>setForm({...form,needed_by:e.target.value})}/></label>
        <label>الأولوية<select value={form.priority} onChange={e=>setForm({...form,priority:e.target.value})}><option value="normal">عادي</option><option value="urgent">عاجل</option></select></label>
        <label className="wide">ملاحظات<textarea value={form.notes} onChange={e=>setForm({...form,notes:e.target.value})} placeholder="تفاصيل إضافية..." /></label>
        <div className="wide"><button disabled={busy}>{busy?"جارٍ الإرسال...":"إرسال الطلب"}</button></div>
      </form>
    </section>}
    <section id="requests" className="panel"><div className="section-head"><h2>{isManager?"الطلبات الواردة":"متابعة طلباتي"}</h2>
      <select value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">كل الحالات</option>
    <option value="received">تم الاستلام</option><option value="new">جديد</option><option value="in_progress">قيد التنفيذ</option><option value="ordered">تم الطلب</option><option value="delayed">متأخر</option><option value="cancelled">ملغي</option></select>
    </div>
    {filtered.length===0 ? <p className="empty">لا توجد طلبات في هذا العرض.</p> : <div className="request-list">{filtered.map(r=><article className="request" key={r.id}>
      <div className="request-head"><div><span className="request-no">WR-{String(r.request_no).padStart(4,"0")}</span><h3>{r.supplier_name || r.item_name}</h3></div><span className={"status "+r.status}>{labels[r.status]||r.status}</span></div>
      <div className="details"><span>القسم: <b>{departments[r.department || ""] || "غير محدد"}</b></span>
    <span>عدد الأصناف: <b>{r.items?.length || 1}</b></span><span>الأولوية: <b>{priorities[r.priority]}</b></span><span>تاريخ الطلب: <b>{new Date(r.created_at).toLocaleDateString("ar-SA")}</b></span>{r.needed_by&&<span>مطلوب قبل: <b>{new Date(r.needed_by).toLocaleDateString("ar-SA")}</b></span>}</div>
      <div className="request-items">
      {(r.items?.length ? r.items : [{
        item_name:r.item_name,
        quantity:r.quantity,
        unit:r.unit
      }]).map((item,index)=>
        <div className="request-item" key={index}>
          <strong>{item.item_name}</strong>
          <span>{item.quantity} {item.unit}</span>
        </div>
      )}
    </div>

    {r.received_at && <p className="note">
      تاريخ الاستلام: {new Date(r.received_at).toLocaleString("ar-SA", {
        timeZone:"Asia/Riyadh"
      })}
    </p>}

    {isRequester && r.status === "ordered" &&
      r.requester_email === session.user.email &&
      <button className="receive-button" disabled={busy}
        onClick={()=>receiveRequest(r.id)}>
        تأكيد الاستلام
      </button>
    }

    {r.notes&&<p className="note">ملاحظات الطلب: {r.notes}</p>}{r.manager_note&&<p className="note">رد المدير: {r.manager_note}</p>}
      {isManager && r.status !== "received" && <div className="manager-actions"><label>تحديث الحالة<select value={r.status} disabled={busy} onChange={e=>updateRequest(r.id,{status:e.target.value})}><option value="new">جديد</option><option value="in_progress">قيد التنفيذ</option><option value="ordered">تم الطلب</option><option value="delayed">متأخر</option><option value="cancelled">ملغي</option></select></label>
        <label>ملاحظة المدير<input defaultValue={r.manager_note||""} placeholder="أضف توضيحاً..." onBlur={e=>{if(e.target.value!==(r.manager_note||"")) updateRequest(r.id,{manager_note:e.target.value});}} /></label>

      </div>}
    {isRequester && r.requester_email === session.user.email &&
      <div className="manager-actions">
        <a className="whatsapp"
          target="_blank"
          rel="noreferrer"
          href={`https://wa.me/?text=${encodeURIComponent(
  [
    "📦 *ESAN | طلب شراء مستودع*",
    "",
    "━━━━━━━━━━━━━",
    "*رقم الطلب:* WR-" + String(r.request_no).padStart(4,"0"),
    "*المورد:* " + (r.supplier_name || "—"),
    "*القسم:* " + (departments[r.department || ""] || "—"),
    "*الأولوية:* " + (r.priority === "urgent" ? "🔴 عاجل" : "عادي"),
    "",
    "*تفاصيل الأصناف:*",
    ...(r.items?.length ? r.items : [{
      item_name:r.item_name,
      quantity:r.quantity,
      unit:r.unit
    }]).map((item,index)=>
      (index+1) + ". " + item.item_name +
      " — " + item.quantity + " " + item.unit
    ),
    "",
    "*حالة الطلب:* " + (labels[r.status] || r.status),
    ...(r.notes ? ["*الملاحظات:* " + r.notes] : []),
    "",
    "━━━━━━━━━━━━━",
    "للاطلاع على الطلب وتحديث حالته، يرجى الدخول إلى النظام:",
    "",
    "https://esan-warehouse-requests.netlify.app/#requests",
    "",
    "*ESAN | Warehouse Management*"
  ].join("\n")
)}`}>
          إرسال الطلب عبر واتساب
        </a>
      </div>
    }
    </article>)}</div>}
    </section>
    {message&&<p className="notice">{message}</p>}
    <footer>ESAN Warehouse Requests · V2.0</footer>
      </div>
    </div>
  </main>;
}
