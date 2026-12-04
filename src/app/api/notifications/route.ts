import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { Resend } from "resend";

function safe(value: unknown) {
  return String(value ?? "—").replace(/[&<>"']/g, c =>
    ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c] || c)
  );
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user || user.email !== "warehouseesan@gmail.com") {
    return NextResponse.json({error:"Forbidden"}, {status:403});
  }

  const { data: profile } = await supabase
    .from("profiles").select("role").eq("id",user.id).single();

  if (profile?.role !== "requester") {
    return NextResponse.json({error:"Forbidden"}, {status:403});
  }

  const body = await request.json().catch(() => null);

  if (typeof body?.requestId !== "string") {
    return NextResponse.json({error:"Missing request ID"}, {status:400});
  }

  const { data: r, error: dbError } = await supabase
    .from("purchase_requests")
    .select("*")
    .eq("id",body.requestId)
    .eq("requester_email",user.email)
    .single();

  if (dbError || !r) {
    return NextResponse.json({error:"Request not found"}, {status:404});
  }

  if (!process.env.RESEND_API_KEY) {
    return NextResponse.json({error:"Email not configured"}, {status:503});
  }

  const resend = new Resend(process.env.RESEND_API_KEY);
  const number = "WR-" + String(r.request_no).padStart(4,"0");

  const { error } = await resend.emails.send({
    from: "ESAN Warehouse <onboarding@resend.dev>",
    to: "warehouseesan@gmail.com",
    subject: `ESAN | طلب شراء جديد - ${number}`,
    html: `<div dir="rtl" style="font-family:Arial;max-width:600px;margin:auto;background:#f4f8fb;padding:24px">
      <div style="background:#168eb5;color:white;padding:24px;border-radius:12px">
        <h2>ESAN Warehouse</h2>
        <p>إشعار طلب شراء جديد</p>
      </div>
      <div style="background:white;padding:24px;border-radius:12px;margin-top:16px">
        <p><b>رقم الطلب:</b> ${safe(number)}</p>
        <p><b>اسم الصنف:</b> ${safe(r.item_name)}</p>
        <p><b>الكمية:</b> ${safe(r.quantity)} ${safe(r.unit)}</p>
        <p><b>الأولوية:</b> ${safe(r.priority === "normal" ? "عادي" : r.priority === "urgent" ? "عاجل" : r.priority)}</p>
        <p><b>تاريخ الحاجة:</b> ${safe(r.needed_by)}</p>
        <p><b>الملاحظات:</b> ${safe(r.notes)}</p>
        <a href="https://esan-warehouse-requests.netlify.app" style="display:inline-block;background:#168eb5;color:white;padding:12px 24px;border-radius:8px;text-decoration:none">عرض الطلبات</a>
      </div>
      <p style="color:#78909c;font-size:12px;text-align:center">ESAN | نظام طلبات المستودع - إرسال تجريبي</p>
    </div>`
  });

  if (error) {
    return NextResponse.json({error:"Email failed"}, {status:500});
  }

  return NextResponse.json({success:true});
}
