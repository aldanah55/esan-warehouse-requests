import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { Resend } from "resend";

export async function GET(request: Request) {
  if (!process.env.REMINDER_SECRET || request.headers.get("authorization") !== `Bearer ${process.env.REMINDER_SECRET}`)
    return NextResponse.json({error:"Unauthorized"}, {status:401});
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
  const {data, error} = await supabase.from("purchase_requests")
    .select("request_no,item_name,quantity,unit,needed_by,status,created_at")
    .in("status", ["new","in_progress","delayed"]);
  if (error) return NextResponse.json({error:error.message},{status:500});
  const manager = process.env.MANAGER_EMAIL;
  if (!manager || !process.env.RESEND_API_KEY) return NextResponse.json({error:"Email settings missing"},{status:500});
  const resend = new Resend(process.env.RESEND_API_KEY);
  const now = new Date();
  const today = now.toISOString().slice(0,10);
  const reminderAge = 24 * 60 * 60 * 1000;
  const due = (data||[]).filter(r =>
    (r.needed_by && r.needed_by <= today) ||
    (now.getTime() - new Date(r.created_at).getTime() >= reminderAge)
  );
  if (!due.length) return NextResponse.json({sent:0, message:"No requests need a reminder"});
  const result = await resend.emails.send({
    from: process.env.EMAIL_FROM || "Warehouse Requests <onboarding@resend.dev>",
    to: manager,
    subject: `تذكير: ${due.length} طلبات مستودع تحتاج متابعة`,
    html: `<div dir="rtl" style="font-family:Arial"><h2>طلبات تحتاج متابعة</h2><ul>${due.map(r=>`<li>WR-${String(r.request_no).padStart(4,"0")} — ${r.item_name} (${r.quantity} ${r.unit}) — الحالة: ${r.status} — تاريخ الطلب: ${new Date(r.created_at).toLocaleDateString("ar-SA")}</li>`).join("")}</ul><p>يرجى مراجعة نظام Warehouse Requests.</p></div>`
  });
  if (result.error) return NextResponse.json({error:result.error.message},{status:500});
  return NextResponse.json({sent:due.length});
}
