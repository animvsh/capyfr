import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.38.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

interface AdminCheckRequest {
  email: string;
}

interface ApproveRequest {
  email: string;
  notes?: string;
}

interface RejectRequest {
  email: string;
  notes?: string;
}

interface AddAdminRequest {
  email: string;
  role?: string;
}

// Verify admin access
async function isAdmin(supabase: any, email: string): Promise<boolean> {
  if (email === "aalang@ucsc.edu") return true;

  const { data } = await supabase
    .from("admin_whitelist")
    .select("email")
    .eq("email", email)
    .maybeSingle();

  return !!data;
}

serve(async (req) => {
  // Handle CORS
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabaseClient = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
    );

    const url = new URL(req.url);
    const path = url.pathname.replace("/functions/v1/admin", "");

    // Get auth token
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(
        JSON.stringify({ error: "Missing authorization header" }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Verify user and admin status
    const {
      data: { user },
    } = await supabaseClient.auth.getUser(authHeader.replace("Bearer ", ""));

    if (!user?.email) {
      return new Response(
        JSON.stringify({ error: "Invalid token" }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const adminCheck = await isAdmin(supabaseClient, user.email);
    if (!adminCheck) {
      return new Response(
        JSON.stringify({ error: "Forbidden: Admin access required" }),
        { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // POST /admin/check - Verify admin access
    if (path === "/check" && req.method === "POST") {
      return new Response(
        JSON.stringify({ isAdmin: true, email: user.email }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // GET /admin/submissions - List all onboarding submissions
    if (path === "/submissions" && req.method === "GET") {
      const { data } = await supabaseClient
        .from("onboarding_submissions")
        .select("*")
        .order("submitted_at", { ascending: false });

      return new Response(
        JSON.stringify({ submissions: data }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // GET /admin/waitlist - Get all waitlist entries
    if (path === "/waitlist" && req.method === "GET") {
      const { data } = await supabaseClient
        .from("waitlist")
        .select("*")
        .order("created_at", { ascending: false });

      return new Response(
        JSON.stringify({ waitlist: data }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // POST /admin/approve - Approve user
    if (path === "/approve" && req.method === "POST") {
      const { email, notes }: ApproveRequest = await req.json();

      // Update profile
      await supabaseClient
        .from("profiles")
        .update({
          waitlist_status: "approved",
          approved_at: new Date().toISOString(),
          admin_notes: notes,
        })
        .eq("email", email);

      // Update waitlist if exists
      await supabaseClient
        .from("waitlist")
        .update({ status: "approved" })
        .eq("email", email);

      // Update onboarding submission if exists
      await supabaseClient
        .from("onboarding_submissions")
        .update({ status: "approved", reviewed_at: new Date().toISOString() })
        .eq("email", email);

      return new Response(
        JSON.stringify({ success: true, message: "User approved" }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // POST /admin/reject - Reject user
    if (path === "/reject" && req.method === "POST") {
      const { email, notes }: RejectRequest = await req.json();

      await supabaseClient
        .from("profiles")
        .update({
          waitlist_status: "rejected",
          admin_notes: notes,
        })
        .eq("email", email);

      await supabaseClient
        .from("waitlist")
        .update({ status: "rejected" })
        .eq("email", email);

      await supabaseClient
        .from("onboarding_submissions")
        .update({ status: "rejected", reviewed_at: new Date().toISOString() })
        .eq("email", email);

      return new Response(
        JSON.stringify({ success: true, message: "User rejected" }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // POST /admin/add-admin - Add email to admin_whitelist
    if (path === "/add-admin" && req.method === "POST") {
      const { email, role = "admin" }: AddAdminRequest = await req.json();

      const { error } = await supabaseClient
        .from("admin_whitelist")
        .insert({ email, role });

      if (error) {
        return new Response(
          JSON.stringify({ error: error.message }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      return new Response(
        JSON.stringify({ success: true, message: "Admin added" }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // DELETE /admin/remove-admin - Remove from admin_whitelist
    if (path === "/remove-admin" && req.method === "DELETE") {
      const { email } = await req.json();

      // Prevent removing super admin
      if (email === "aalang@ucsc.edu") {
        return new Response(
          JSON.stringify({ error: "Cannot remove super admin" }),
          { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      await supabaseClient
        .from("admin_whitelist")
        .delete()
        .eq("email", email);

      return new Response(
        JSON.stringify({ success: true, message: "Admin removed" }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // GET /admin/users - Get all users with profiles
    if (path === "/users" && req.method === "GET") {
      const { data } = await supabaseClient
        .from("profiles")
        .select("*")
        .order("created_at", { ascending: false });

      return new Response(
        JSON.stringify({ users: data }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // GET /admin/icp-profiles - Get all ICP profiles
    if (path === "/icp-profiles" && req.method === "GET") {
      const { data } = await supabaseClient
        .from("icp_profiles")
        .select("*")
        .order("created_at", { ascending: false });

      return new Response(
        JSON.stringify({ profiles: data }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    return new Response(
      JSON.stringify({ error: "Not found" }),
      { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );

  } catch (error) {
    return new Response(
      JSON.stringify({ error: error.message }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
