import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { supabase } from "@/integrations/supabase/client";
import { motion } from "framer-motion";

interface ICPProfile {
  id: string;
  user_id: string;
  profile_name: string;
  target_industries: string[];
  target_company_sizes: string[];
  target_titles: string[];
  target_locations: string[];
  pain_points: string;
  created_at: string;
}

export function ICPProfiles() {
  const [profiles, setProfiles] = useState<ICPProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedProfile, setSelectedProfile] = useState<ICPProfile | null>(null);

  useEffect(() => {
    fetchProfiles();
  }, []);

  const fetchProfiles = async () => {
    setLoading(true);
    try {
      const { data } = await supabase
        .from("icp_profiles")
        .select("*")
        .order("created_at", { ascending: false });

      setProfiles(data || []);
    } catch (error) {
      console.error("Error fetching ICP profiles:", error);
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Are you sure you want to delete this profile?")) return;

    try {
      await supabase.from("icp_profiles").delete().eq("id", id);
      setProfiles(profiles.filter((p) => p.id !== id));
      setSelectedProfile(null);
    } catch (error) {
      console.error("Error deleting profile:", error);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-6"
    >
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-bold">ICP Profiles</h2>
        <span className="text-sm text-gray-500">
          {profiles.length} profile{profiles.length !== 1 ? "s" : ""}
        </span>
      </div>

      {loading ? (
        <div className="flex justify-center py-12">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
        </div>
      ) : profiles.length === 0 ? (
        <Card className="p-12 text-center">
          <i className="fa-solid fa-crosshairs text-4xl text-gray-300 mb-4" />
          <p className="text-gray-500">No ICP profiles found</p>
        </Card>
      ) : (
        <div className="grid gap-4">
          {profiles.map((profile) => (
            <Card key={profile.id} className="p-6">
              <div className="flex items-start justify-between">
                <div className="flex-1">
                  <h3 className="font-semibold text-lg mb-2">
                    {profile.profile_name || "Unnamed Profile"}
                  </h3>
                  <div className="flex flex-wrap gap-2 mb-3">
                    {profile.target_industries?.map((ind) => (
                      <span
                        key={ind}
                        className="px-2 py-1 bg-indigo-100 text-indigo-700 rounded text-xs"
                      >
                        {ind}
                      </span>
                    ))}
                    {profile.target_titles?.map((title) => (
                      <span
                        key={title}
                        className="px-2 py-1 bg-purple-100 text-purple-700 rounded text-xs"
                      >
                        {title}
                      </span>
                    ))}
                  </div>
                  {profile.pain_points && (
                    <p className="text-sm text-gray-600 line-clamp-2">{profile.pain_points}</p>
                  )}
                  <p className="text-xs text-gray-400 mt-2">
                    Created {new Date(profile.created_at).toLocaleDateString()}
                  </p>
                </div>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setSelectedProfile(profile)}
                  >
                    <i className="fa-solid fa-eye" />
                  </Button>
                  <Button
                    size="sm"
                    variant="destructive"
                    onClick={() => handleDelete(profile.id)}
                  >
                    <i className="fa-solid fa-trash" />
                  </Button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Detail Modal */}
      {selectedProfile && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <Card className="max-w-2xl w-full max-h-[80vh] overflow-y-auto p-6">
            <div className="flex items-center justify-between mb-6">
              <h3 className="text-xl font-bold">ICP Profile Details</h3>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setSelectedProfile(null)}
              >
                <i className="fa-solid fa-xmark" />
              </Button>
            </div>

            <div className="space-y-4">
              <DetailRow label="Profile Name" value={selectedProfile.profile_name} />
              <DetailRow
                label="Target Industries"
                value={selectedProfile.target_industries?.join(", ")}
              />
              <DetailRow
                label="Company Sizes"
                value={selectedProfile.target_company_sizes?.join(", ")}
              />
              <DetailRow
                label="Target Titles"
                value={selectedProfile.target_titles?.join(", ")}
              />
              <DetailRow
                label="Target Locations"
                value={selectedProfile.target_locations?.join(", ")}
              />
              <DetailRow label="Pain Points" value={selectedProfile.pain_points} />
              <DetailRow
                label="Created At"
                value={new Date(selectedProfile.created_at).toLocaleString()}
              />
            </div>
          </Card>
        </div>
      )}
    </motion.div>
  );
}

function DetailRow({ label, value }: { label: string; value: string | undefined }) {
  return (
    <div>
      <p className="text-sm font-medium text-gray-500">{label}</p>
      <p className="text-gray-900">{value || "—"}</p>
    </div>
  );
}
