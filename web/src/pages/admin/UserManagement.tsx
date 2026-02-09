import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { supabase } from "@/integrations/supabase/client";
import { motion } from "framer-motion";
import { useAuth } from "@/hooks/useAuth";

interface UserManagementProps {
  onUpdate: () => void;
}

interface UserProfile {
  id: string;
  user_id: string;
  email: string;
  full_name: string | null;
  waitlist_status: string;
  admin_notes: string | null;
  created_at: string;
}

interface AdminWhitelist {
  id: string;
  email: string;
  role: string;
  created_at: string;
}

export function UserManagement({ onUpdate }: UserManagementProps) {
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [adminWhitelist, setAdminWhitelist] = useState<AdminWhitelist[]>([]);
  const [loading, setLoading] = useState(true);
  const [newAdminEmail, setNewAdminEmail] = useState("");
  const { user: currentUser } = useAuth();

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    setLoading(true);
    try {
      const [usersRes, adminRes] = await Promise.all([
        supabase.from("profiles").select("*").order("created_at", { ascending: false }),
        supabase.from("admin_whitelist").select("*").order("created_at", { ascending: false }),
      ]);

      setUsers(usersRes.data || []);
      setAdminWhitelist(adminRes.data || []);
    } catch (error) {
      console.error("Error fetching data:", error);
    } finally {
      setLoading(false);
    }
  };

  const handleUpdateStatus = async (userId: string, status: string) => {
    try {
      await supabase
        .from("profiles")
        .update({
          waitlist_status: status,
          approved_at: status === "approved" ? new Date().toISOString() : null,
        })
        .eq("user_id", userId);

      setUsers(
        users.map((u) =>
          u.user_id === userId ? { ...u, waitlist_status: status } : u
        )
      );
      onUpdate();
    } catch (error) {
      console.error("Error updating status:", error);
    }
  };

  const handleAddAdmin = async () => {
    if (!newAdminEmail) return;

    try {
      await supabase.from("admin_whitelist").insert({
        email: newAdminEmail,
        role: "admin",
      });

      setNewAdminEmail("");
      fetchData();
    } catch (error) {
      console.error("Error adding admin:", error);
    }
  };

  const handleRemoveAdmin = async (id: string) => {
    if (!confirm("Remove admin access?")) return;

    try {
      await supabase.from("admin_whitelist").delete().eq("id", id);
      setAdminWhitelist(adminWhitelist.filter((a) => a.id !== id));
    } catch (error) {
      console.error("Error removing admin:", error);
    }
  };

  const handleUpdateNotes = async (userId: string, notes: string) => {
    try {
      await supabase.from("profiles").update({ admin_notes: notes }).eq("user_id", userId);
      setUsers(
        users.map((u) => (u.user_id === userId ? { ...u, admin_notes: notes } : u))
      );
    } catch (error) {
      console.error("Error updating notes:", error);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-6"
    >
      <h2 className="text-2xl font-bold">User Management</h2>

      {/* Admin Whitelist Section */}
      <Card className="p-6">
        <h3 className="text-lg font-bold mb-4">Admin Whitelist</h3>
        <div className="flex gap-2 mb-4">
          <Input
            type="email"
            placeholder="admin@example.com"
            value={newAdminEmail}
            onChange={(e) => setNewAdminEmail(e.target.value)}
            className="flex-1"
          />
          <Button onClick={handleAddAdmin}>
            <i className="fa-solid fa-plus mr-2" />
            Add Admin
          </Button>
        </div>
        <div className="space-y-2">
          {adminWhitelist.map((admin) => (
            <div
              key={admin.id}
              className="flex items-center justify-between p-3 bg-gray-50 rounded-lg"
            >
              <div>
                <p className="font-medium">{admin.email}</p>
                <p className="text-xs text-gray-500">
                  {admin.role} • Added {new Date(admin.created_at).toLocaleDateString()}
                </p>
              </div>
              {!admin.email.includes("aalang@ucsc.edu") && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-red-500 hover:text-red-700"
                  onClick={() => handleRemoveAdmin(admin.id)}
                >
                  <i className="fa-solid fa-trash" />
                </Button>
              )}
            </div>
          ))}
        </div>
      </Card>

      {/* Users List */}
      {loading ? (
        <div className="flex justify-center py-12">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
        </div>
      ) : (
        <Card className="overflow-hidden">
          <table className="w-full">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Email</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Status</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Notes</th>
                <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {users.map((user) => (
                <tr key={user.id} className="hover:bg-gray-50">
                  <td className="px-6 py-4">
                    <p className="text-sm font-medium text-gray-900">{user.email}</p>
                    {user.full_name && (
                      <p className="text-xs text-gray-500">{user.full_name}</p>
                    )}
                  </td>
                  <td className="px-6 py-4">
                    <select
                      value={user.waitlist_status}
                      onChange={(e) => handleUpdateStatus(user.user_id, e.target.value)}
                      className={`px-2 py-1 rounded-full text-xs font-medium border-0 ${
                        user.waitlist_status === "pending"
                          ? "bg-yellow-100 text-yellow-700"
                          : user.waitlist_status === "approved"
                          ? "bg-green-100 text-green-700"
                          : "bg-red-100 text-red-700"
                      }`}
                    >
                      <option value="pending">Pending</option>
                      <option value="approved">Approved</option>
                      <option value="rejected">Rejected</option>
                    </select>
                  </td>
                  <td className="px-6 py-4">
                    <input
                      type="text"
                      placeholder="Add notes..."
                      defaultValue={user.admin_notes || ""}
                      onBlur={(e) => handleUpdateNotes(user.user_id, e.target.value)}
                      className="w-full text-sm border-gray-300 rounded focus:ring-indigo-500 focus:border-indigo-500"
                    />
                  </td>
                  <td className="px-6 py-4 text-right">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        const notes = prompt("Enter admin notes:", user.admin_notes || "");
                        if (notes !== null) handleUpdateNotes(user.user_id, notes);
                      }}
                    >
                      <i className="fa-solid fa-edit" />
                    </Button>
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
