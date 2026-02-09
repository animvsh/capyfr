import { Button } from "@/components/ui/button";
import { motion } from "framer-motion";

interface ConfirmationStepProps {
  data: Record<string, any>;
  onSubmit: () => void;
  onBack: () => void;
  loading: boolean;
}

export function ConfirmationStep({ data, onSubmit, onBack, loading }: ConfirmationStepProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -20 }}
      className="bg-white rounded-2xl shadow-xl p-8"
    >
      <div className="text-center mb-8">
        <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-gradient-to-br from-green-500 to-emerald-500 text-white mb-6">
          <i className="fa-solid fa-check text-2xl" />
        </div>
        <h1 className="text-3xl font-bold mb-2">You're all set!</h1>
        <p className="text-gray-600">Review your information before submitting</p>
      </div>

      {/* Summary */}
      <div className="bg-gray-50 rounded-xl p-6 mb-6 space-y-4">
        <div>
          <h3 className="text-sm font-semibold text-gray-500 mb-1">Product</h3>
          <p className="font-medium">{data.productName || "Not specified"}</p>
          {data.productUrl && (
            <p className="text-sm text-gray-600">{data.productUrl}</p>
          )}
        </div>

        <div>
          <h3 className="text-sm font-semibold text-gray-500 mb-1">Target Industries</h3>
          <div className="flex flex-wrap gap-2">
            {data.targetIndustries?.map((industry: string) => (
              <span
                key={industry}
                className="px-3 py-1 bg-indigo-100 text-indigo-700 rounded-full text-sm"
              >
                {industry}
              </span>
            )) || <span className="text-gray-400">None selected</span>}
          </div>
        </div>

        <div>
          <h3 className="text-sm font-semibold text-gray-500 mb-1">Target Titles</h3>
          <div className="flex flex-wrap gap-2">
            {data.targetTitles?.map((title: string) => (
              <span
                key={title}
                className="px-3 py-1 bg-purple-100 text-purple-700 rounded-full text-sm"
              >
                {title}
              </span>
            )) || <span className="text-gray-400">None selected</span>}
          </div>
        </div>

        {data.companyName && (
          <div>
            <h3 className="text-sm font-semibold text-gray-500 mb-1">Company</h3>
            <p className="font-medium">{data.companyName}</p>
            {data.companySize && (
              <p className="text-sm text-gray-600">{data.companySize}</p>
            )}
          </div>
        )}
      </div>

      {/* Info Message */}
      <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 mb-6">
        <div className="flex gap-3">
          <i className="fa-solid fa-info-circle text-blue-500 mt-0.5" />
          <div>
            <p className="font-medium text-blue-900">What happens next?</p>
            <p className="text-sm text-blue-700 mt-1">
              Your application will be reviewed by our team. Once approved, you'll receive an email notification and can start using Capy right away.
            </p>
          </div>
        </div>
      </div>

      {/* Navigation */}
      <div className="flex gap-4">
        <Button
          variant="outline"
          onClick={onBack}
          disabled={loading}
          className="flex-1 h-12 text-base font-semibold"
        >
          <i className="fa-solid fa-arrow-left mr-2" />
          Back
        </Button>
        <Button
          onClick={onSubmit}
          disabled={loading}
          className="flex-1 h-12 text-base font-semibold bg-gradient-to-r from-green-500 to-emerald-500 hover:from-green-600 hover:to-emerald-600"
        >
          {loading ? (
            <>
              <i className="fa-solid fa-circle-notch fa-spin mr-2" />
              Submitting...
            </>
          ) : (
            <>
              Submit Application
              <i className="fa-solid fa-paper-plane ml-2" />
            </>
          )}
        </Button>
      </div>
    </motion.div>
  );
}
