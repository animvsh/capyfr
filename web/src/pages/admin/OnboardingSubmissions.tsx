import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { supabase } from "@/integrations/supabase/client";
import { motion } from "framer-motion";

interface OnboardingSubmissionsProps {
  onUpdate: () => void;
}

interface Submission {
  id: string;
  email: string;
  product_name: string;
  product_url: string;
  target_industries: string[];
  target_titles: string[];
  company_name: string;
  status: string;
  submitted_at: string;
}

export function OnboardingSubmissions({ onUpdate }: OnboardingSubmissionsProps) {
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<"all" | "pending" | "approved" | "rejected">("all");
  const [selectedSubmission, setSelectedSubmission] = useState<Submission | null>(null);

  useEffect(() => {
    fetchSubmissions();
  }, [filter]);

  const fetchSubmissions = async () => {
    setLoading(true);
    try {
      let query = supabase
        .from("onboarding_submissions")
        .select("*")
        .order("submitted_at", { ascending: false });

      if (filter !== "all") {
        query = query.eq("status", filter);
      }

      const { data } = await query;
      setSubmissions(data || []);
    } catch (error) {
      console.error("Error fetching submissions:", error);
    } finally {
      setLoading(false);
    }
  };

  const handleApprove = async (submission: Submission) => {
    try {
      // Update submission status
      await supabase
        .from("onboarding_submissions")
        .update({ status: "approved", reviewed_at: new Date().toISOString() })
        .eq("id", submission.id);

      // Update user profile waitlist status
      await supabase
        .from("profiles")
        .update({
          waitlist_status: "approved",
          approved_at: new Date().toISOString(),
        })
        .eq("email", submission.email);

      // Create ICP profile from submission
      await supabase.from("icp_profiles").insert({
        user_id: submission.user_id,
        profile_name: `${submission.product_name} ICP`,
        target_industries: submission.target_industries,
        target_titles: submission.target_titles,
      });

      setSubmissions(submissions.filter((s) => s.id !== submission.id));
      setSelectedSubmission(null);
      onUpdate();
    } catch (error) {
      console.error("Error approving submission:", error);
    }
  };

  const handleReject = async (submission: Submission) => {
    try {
      await supabase
        .from("onboarding_submissions")
        .update({ status: "rejected", reviewed_at: new Date().toISOString() })
        .eq("id", submission.id);

      await supabase
        .from("profiles")
        .update({ waitlist_status: "rejected" })
        .eq("email", submission.email);

      setSubmissions(submissions.filter((s) => s.id !== submission.id));
      setSelectedSubmission(null);
      onUpdate();
    } catch (error) {
      console.error("Error rejecting submission:", error);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-6"
    >
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-bold">Onboarding Submissions</h2>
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
        </div>
      </div>

      {loading ? (
        <div className="flex justify-center py-12">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
        </div>
      ) : submissions.length === 0 ? (
        <Card className="p-12 text-center">
          <i className="fa-solid fa-inbox text-4xl text-gray-300 mb-4" />
          <p className="text-gray-500">No submissions found</p>
        </Card>
      ) : (
        <div className="grid gap-4">
          {submissions.map((submission) => (
            <Card key={submission.id} className="p-6">
              <div className="flex items-start justify-between">
                <div className="flex-1">
                  <div className="flex items-center gap-3 mb-2">
                    <h3 className="font-semibold text-lg">{submission.product_name}</h3>
                    <span
                      className={`px-2 py-1 rounded-full text-xs font-medium ${
                        submission.status === "pending"
                          ? "bg-yellow-100 text-yellow-700"
                          : submission.status === "approved"
                          ? "bg-green-100 text-green-700"
                          : "bg-red-100 text-red-700"
                      }`}
                    >
                      {submission.status}
                    </span>
                  </div>
                  <p className="text-sm text-gray-600 mb-2">{submission.email}</p>
                  {submission.product_url && (
                    <a
                      href={submission.product_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-sm text-indigo-600 hover:underline"
                    >
                      {submission.product_url}
                    </a>
                  )}
                  <div className="flex flex-wrap gap-2 mt-3">
                    {submission.target_industries?.map((ind) => (
                      <span
                        key={ind}
                        className="px-2 py-1 bg-indigo-100 text-indigo-700 rounded text-xs"
                      >
                        {ind}
                      </span>
                    ))}
                  </div>
                </div>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setSelectedSubmission(submission)}
                  >
                    <i className="fa-solid fa-eye" />
                  </Button>
                  {submission.status === "pending" && (
                    <>
                      <Button
                        size="sm"
                        className="bg-green-500 hover:bg-green-600"
                        onClick={() => handleApprove(submission)}
                      >
                        <i className="fa-solid fa-check" />
                      </Button>
                      <Button
                        size="sm"
                        variant="destructive"
                        onClick={() => handleReject(submission)}
                      >
                        <i className="fa-solid fa-xmark" />
                      </Button>
                    </>
                  )}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Detail Modal */}
      {selectedSubmission && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <Card className="max-w-2xl w-full max-h-[80vh] overflow-y-auto p-6">
            <div className="flex items-center justify-between mb-6">
              <h3 className="text-xl font-bold">Submission Details</h3>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setSelectedSubmission(null)}
              >
                <i className="fa-solid fa-xmark" />
              </Button>
            </div>

            <div className="space-y-4">
              <DetailRow label="Email" value={selectedSubmission.email} />
              <DetailRow label="Product Name" value={selectedSubmission.product_name} />
              <DetailRow label="Product URL" value={selectedSubmission.product_url} />
              <DetailRow
                label="Target Industries"
                value={selectedSubmission.target_industries?.join(", ")}
              />
              <DetailRow
                label="Target Titles"
                value={selectedSubmission.target_titles?.join(", ")}
              />
              <DetailRow label="Company Name" value={selectedSubmission.company_name} />
              <DetailRow
                label="Submitted At"
                value={new Date(selectedSubmission.submitted_at).toLocaleString()}
              />

              {selectedSubmission.status === "pending" && (
                <div className="flex gap-3 pt-4 border-t">
                  <Button
                    className="flex-1 bg-green-500 hover:bg-green-600"
                    onClick={() => handleApprove(selectedSubmission)}
                  >
                    <i className="fa-solid fa-check mr-2" />
                    Approve
                  </Button>
                  <Button
                    variant="destructive"
                    className="flex-1"
                    onClick={() => handleReject(selectedSubmission)}
                  >
                    <i className="fa-solid fa-xmark mr-2" />
                    Reject
                  </Button>
                </div>
              )}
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
