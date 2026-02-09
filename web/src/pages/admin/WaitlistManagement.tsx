import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { supabase } from "@/integrations/supabase/client";
import { motion } from "framer-motion";

interface WaitlistManagementProps {
  onUpdate: () => void;
}

interface WaitlistEntry {
  id: string;
  email: string;
  company: string;
  use_case: string;
  status: string;
  created_at: string;
}

export function WaitlistManagement({ onUpdate }: WaitlistManagementProps) {
  const [entries, setEntries] = useState<WaitlistEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<"all" | "pending" | "approved" | "rejected">("all");

  useEffect(() => {
    fetchEntries();
  }, [filter]);

  const fetchEntries = async () => {
    setLoading(true);
    try {
      let query = supabase
        .from("waitlist")
        .select("*")
        .order("created_at", { ascending: false });

      if (filter !== "all") {
        query = query.eq("status", filter);
      }

      const { data } = await query;
      setEntries(data || []);
    } catch (error) {
      console.error("Error fetching waitlist:", error);
    } finally {
      setLoading(false);
    }
  };

  const handleApprove = async (entry: WaitlistEntry) => {
    try {
      await supabase
        .from("waitlist")
        .update({ status: "approved" })
        .eq("id", entry.id);

      // Also update profile if exists
      await supabase
        .from("profiles")
        .update({
          waitlist_status: "approved",
          approved_at: new Date().toISOString(),
        })
        .eq("email", entry.email);

      setEntries(entries.filter((e) => e.id !== entry.id));
      onUpdate();
    } catch (error) {
      console.error("Error approving entry:", error);
    }
  };

  const handleReject = async (entry: WaitlistEntry) => {
    try {
      await supabase
        .from("waitlist")
        .update({ status: "rejected" })
        .eq("id", entry.id);

      await supabase
        .from("profiles")
        .update({ waitlist_status: "rejected" })
        .eq("email", entry.email);

      setEntries(entries.filter((e) => e.id !== entry.id));
      onUpdate();
    } catch (error) {
      console.error("Error rejecting entry:", error);
    }
  };

  const exportToCSV = () => {
    const headers = ["Email", "Company", "Use Case", "Status", "Created At"];
    const rows = entries.map((e) => [
      e.email,
      e.company || "",
      e.use_case || "",
      e.status,
      e.created_at,
    ]);

    const csv = [headers, ...rows].map((row) => row.join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `waitlist-${new Date().toISOString().split("T")[0]}.csv`;
    a.click();
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-6"
    >
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-bold">Waitlist Management</h2>
        <div className="flex gap-2">
          {(["all", "pending", "approved", "rejected"] as const).map((status) => (
            <button
              key={status}
              onClick={() => setFilter(status)}
              className={`px-4 py-2 rounded-lg font-medium transition-all ${
                filter === status
                  ? "bg-gradient-to-r from-indigo-500 to-purple-500 text-white"
                  : "bg-white text-gray-700 hover:bg-gray-100"
              }`}
            >
              {status.charAt(0).toUpperCase() + status.slice(1)}
            </button>
          ))}
          <Button variant="outline" onClick={exportToCSV}>
            <i className="fa-solid fa-download mr-2" />
            Export CSV
          </Button>
        </div>
      </div>

      {loading ? (
        <div className="flex justify-center py-12">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
        </div>
      ) : entries.length === 0 ? (
        <Card className="p-12 text-center">
          <i className="fa-solid fa-inbox text-4xl text-gray-300 mb-4" />
          <p className="text-gray-500">No waitlist entries found</p>
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <table className="w-full">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Email</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Company</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Use Case</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Status</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Date</th>
                <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {entries.map((entry) => (
                <tr key={entry.id} className="hover:bg-gray-50">
                  <td className="px-6 py-4 text-sm font-medium text-gray-900">{entry.email}</td>
                  <td className="px-6 py-4 text-sm text-gray-600">{entry.company || "—"}</td>
                  <td className="px-6 py-4 text-sm text-gray-600 max-w-xs truncate">
                    {entry.use_case || "—"}
                  </td>
                  <td className="px-6 py-4">
                    <span
                      className={`px-2 py-1 rounded-full text-xs font-medium ${
                        entry.status === "pending"
                          ? "bg-yellow-100 text-yellow-700"
                          : entry.status === "approved"
                          ? "bg-green-100 text-green-700"
                          : "bg-red-100 text-red-700"
                      }`}
                    >
                      {entry.status}
                    </span>
                  </td>
                  <td className="px-6 py-4 text-sm text-gray-600">
                    {new Date(entry.created_at).toLocaleDateString()}
                  </td>
                  <td className="px-6 py-4 text-right">
                    {entry.status === "pending" && (
                      <div className="flex justify-end gap-2">
                        <Button
                          size="sm"
                          className="bg-green-500 hover:bg-green-600"
                          onClick={() => handleApprove(entry)}
                        >
                          <i className="fa-solid fa-check" />
                        </Button>
                        <Button
                          size="sm"
                          variant="destructive"
                          onClick={() => handleReject(entry)}
                        >
                          <i className="fa-solid fa-xmark" />
                        </Button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </motion.div>
  );
}
