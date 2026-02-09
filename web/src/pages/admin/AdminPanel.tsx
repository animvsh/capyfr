import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { motion } from "framer-motion";

// Import admin components
import { OnboardingSubmissions } from "./OnboardingSubmissions";
import { WaitlistManagement } from "./WaitlistManagement";
import { ICPProfiles } from "./ICPProfiles";
import { UserManagement } from "./UserManagement";

type Tab = "overview" | "submissions" | "waitlist" | "icp" | "users";

export default function AdminPanel() {
  const navigate = useNavigate();
  const { user, isAdmin, loading } = useAuth();
  const [activeTab, setActiveTab] = useState<Tab>("overview");
  const [stats, setStats] = useState({
    totalSubmissions: 0,
    pendingSubmissions: 0,
    totalWaitlist: 0,
    pendingWaitlist: 0,
    approvedUsers: 0,
  });

  useEffect(() => {
    if (!loading && !isAdmin) {
      navigate("/");
    }
  }, [isAdmin, loading, navigate]);

  useEffect(() => {
    if (isAdmin) {
      fetchStats();
    }
  }, [isAdmin]);

  const fetchStats = async () => {
    try {
      const [submissionsRes, waitlistRes, profilesRes] = await Promise.all([
        supabase.from("onboarding_submissions").select("id, status"),
        supabase.from("waitlist").select("id, status"),
        supabase.from("profiles").select("id, waitlist_status"),
      ]);

      const submissions = submissionsRes.data || [];
      const waitlist = waitlistRes.data || [];
      const profiles = profilesRes.data || [];

      setStats({
        totalSubmissions: submissions.length,
        pendingSubmissions: submissions.filter((s: any) => s.status === "pending").length,
        totalWaitlist: waitlist.length,
        pendingWaitlist: waitlist.filter((w: any) => w.status === "pending").length,
        approvedUsers: profiles.filter((p: any) => p.waitlist_status === "approved").length,
      });
    } catch (error) {
      console.error("Error fetching stats:", error);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="h-12 w-12 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    );
  }

  if (!isAdmin) {
    return null;
  }

  const tabs = [
    { id: "overview" as Tab, label: "Overview", icon: "fa-chart-line" },
    { id: "submissions" as Tab, label: "Submissions", icon: "fa-file-alt" },
    { id: "waitlist" as Tab, label: "Waitlist", icon: "fa-users" },
    { id: "icp" as Tab, label: "ICP Profiles", icon: "fa-crosshairs" },
    { id: "users" as Tab, label: "Users", icon: "fa-user-cog" },
  ];

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <header className="bg-white border-b border-gray-200">
        <div className="container mx-auto px-4 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 bg-gradient-to-br from-indigo-500 to-purple-500 rounded-full flex items-center justify-center">
                <span className="text-xl">🦫</span>
              </div>
              <div>
                <h1 className="text-xl font-bold">Capy Admin</h1>
                <p className="text-sm text-gray-500">{user?.email}</p>
              </div>
            </div>
            <Button variant="outline" onClick={() => navigate("/")}>
              <i className="fa-solid fa-home mr-2" />
              Back to App
            </Button>
          </div>
        </div>
      </header>

      <div className="container mx-auto px-4 py-6">
        <div className="flex gap-6">
          {/* Sidebar */}
          <aside className="w-64 flex-shrink-0">
            <nav className="bg-white rounded-xl shadow-sm p-4 space-y-1">
              {tabs.map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg text-left transition-all ${
                    activeTab === tab.id
                      ? "bg-gradient-to-r from-indigo-500 to-purple-500 text-white"
                      : "hover:bg-gray-100 text-gray-700"
                  }`}
                >
                  <i className={`fa-solid ${tab.icon} w-5 text-center`} />
                  <span className="font-medium">{tab.label}</span>
                </button>
              ))}
            </nav>
          </aside>

          {/* Main Content */}
          <main className="flex-1">
            {activeTab === "overview" && (
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                className="space-y-6"
              >
                <h2 className="text-2xl font-bold">Dashboard Overview</h2>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                  <StatCard
                    title="Onboarding Submissions"
                    value={stats.totalSubmissions}
                    subtitle={`${stats.pendingSubmissions} pending`}
                    icon="fa-file-alt"
                    color="indigo"
                  />
                  <StatCard
                    title="Waitlist Signups"
                    value={stats.totalWaitlist}
                    subtitle={`${stats.pendingWaitlist} pending`}
                    icon="fa-users"
                    color="purple"
                  />
                  <StatCard
                    title="Approved Users"
                    value={stats.approvedUsers}
                    subtitle="Active accounts"
                    icon="fa-user-check"
                    color="green"
                  />
                  <StatCard
                    title="Conversion Rate"
                    value={`${stats.totalWaitlist > 0 ? Math.round((stats.approvedUsers / stats.totalWaitlist) * 100) : 0}%`}
                    subtitle="Waitlist to approval"
                    icon="fa-chart-line"
                    color="blue"
                  />
                </div>

                {/* Quick Actions */}
                <Card className="p-6">
                  <h3 className="text-lg font-bold mb-4">Quick Actions</h3>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <Button
                      variant="outline"
                      className="h-auto flex-col gap-2 py-4"
                      onClick={() => setActiveTab("submissions")}
                    >
                      <i className="fa-solid fa-file-alt text-2xl text-indigo-500" />
                      <span>Review Submissions</span>
                    </Button>
                    <Button
                      variant="outline"
                      className="h-auto flex-col gap-2 py-4"
                      onClick={() => setActiveTab("waitlist")}
                    >
                      <i className="fa-solid fa-users text-2xl text-purple-500" />
                      <span>Manage Waitlist</span>
                    </Button>
                    <Button
                      variant="outline"
                      className="h-auto flex-col gap-2 py-4"
                      onClick={() => setActiveTab("users")}
                    >
                      <i className="fa-solid fa-user-cog text-2xl text-green-500" />
                      <span>User Management</span>
                    </Button>
                  </div>
                </Card>
              </motion.div>
            )}

            {activeTab === "submissions" && <OnboardingSubmissions onUpdate={fetchStats} />}
            {activeTab === "waitlist" && <WaitlistManagement onUpdate={fetchStats} />}
            {activeTab === "icp" && <ICPProfiles />}
            {activeTab === "users" && <UserManagement onUpdate={fetchStats} />}
          </main>
        </div>
      </div>
    </div>
  );
}

interface StatCardProps {
  title: string;
  value: number | string;
  subtitle: string;
  icon: string;
  color: "indigo" | "purple" | "green" | "blue";
}

function StatCard({ title, value, subtitle, icon, color }: StatCardProps) {
  const colorClasses = {
    indigo: "from-indigo-500 to-indigo-600",
    purple: "from-purple-500 to-purple-600",
    green: "from-green-500 to-green-600",
    blue: "from-blue-500 to-blue-600",
  };

  return (
    <Card className="p-6">
      <div className="flex items-center gap-4">
        <div className={`w-12 h-12 rounded-xl bg-gradient-to-br ${colorClasses[color]} flex items-center justify-center text-white`}>
          <i className={`fa-solid ${icon} text-xl`} />
        </div>
        <div>
          <p className="text-sm text-gray-500">{title}</p>
          <p className="text-2xl font-bold">{value}</p>
          <p className="text-xs text-gray-400">{subtitle}</p>
        </div>
      </div>
    </Card>
  );
}
