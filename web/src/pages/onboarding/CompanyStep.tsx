import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { motion } from "framer-motion";

interface CompanyStepProps {
  data: {
    companyName: string;
    companySize: string;
    currentMethods: string;
  };
  onNext: (data: { companyName: string; companySize: string; currentMethods: string }) => void;
  onBack: () => void;
}

const COMPANY_SIZES = [
  "Just me",
  "2-10 people",
  "11-50 people",
  "51-200 people",
  "201+ people",
];

const OUTREACH_METHODS = [
  "Cold email",
  "LinkedIn outreach",
  "Cold calling",
  "Paid ads",
  "Referrals",
  "Content marketing",
  "Events/conferences",
  "Other",
];

export function CompanyStep({ data, onNext, onBack }: CompanyStepProps) {
  const [companyName, setCompanyName] = useState(data.companyName);
  const [companySize, setCompanySize] = useState(data.companySize);
  const [currentMethods, setCurrentMethods] = useState<string[]>([]);
  const [customMethod, setCustomMethod] = useState("");
  const [otherMethod, setOtherMethod] = useState("");

  const handleSubmit = () => {
    const methods = [...currentMethods];
    if (currentMethods.includes("Other") && otherMethod) {
      methods.push(otherMethod);
    }
    onNext({
      companyName,
      companySize,
      currentMethods: methods.join(", "),
    });
  };

  const toggleMethod = (method: string) => {
    if (currentMethods.includes(method)) {
      setCurrentMethods(currentMethods.filter((m) => m !== method));
    } else {
      setCurrentMethods([...currentMethods, method]);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -20 }}
      className="bg-white rounded-2xl shadow-xl p-8"
    >
      <div className="text-center mb-8">
        <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-gradient-to-br from-indigo-500 to-purple-500 text-white mb-6">
          <i className="fa-solid fa-building text-2xl" />
        </div>
        <h1 className="text-3xl font-bold mb-2">About your company</h1>
        <p className="text-gray-600">Help us understand your business better</p>
      </div>

      <div className="space-y-6">
        <div>
          <label className="block text-sm font-semibold mb-2">
            Company Name
          </label>
          <Input
            type="text"
            placeholder="Your company name"
            value={companyName}
            onChange={(e) => setCompanyName(e.target.value)}
            className="h-12 text-base"
          />
        </div>

        <div>
          <label className="block text-sm font-semibold mb-3">Team Size</label>
          <div className="grid grid-cols-2 gap-3">
            {COMPANY_SIZES.map((size) => (
              <button
                key={size}
                type="button"
                onClick={() => setCompanySize(size)}
                className={`px-4 py-3 rounded-xl text-sm font-medium transition-all ${
                  companySize === size
                    ? "bg-gradient-to-r from-indigo-500 to-purple-500 text-white"
                    : "bg-gray-100 text-gray-700 hover:bg-gray-200"
                }`}
              >
                {size}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="block text-sm font-semibold mb-3">
            How do you currently do outreach? (Select all that apply)
          </label>
          <div className="flex flex-wrap gap-2">
            {OUTREACH_METHODS.map((method) => (
              <button
                key={method}
                type="button"
                onClick={() => toggleMethod(method)}
                className={`px-4 py-2 rounded-full text-sm font-medium transition-all ${
                  currentMethods.includes(method)
                    ? "bg-gradient-to-r from-indigo-500 to-purple-500 text-white"
                    : "bg-gray-100 text-gray-700 hover:bg-gray-200"
                }`}
              >
                {method}
              </button>
            ))}
          </div>
        </div>

        {/* Navigation */}
        <div className="flex gap-4">
          <Button
            variant="outline"
            onClick={onBack}
            className="flex-1 h-12 text-base font-semibold"
          >
            <i className="fa-solid fa-arrow-left mr-2" />
            Back
          </Button>
          <Button
            onClick={handleSubmit}
            className="flex-1 h-12 text-base font-semibold bg-gradient-to-r from-indigo-500 to-purple-500 hover:from-indigo-600 hover:to-purple-600"
          >
            Continue
            <i className="fa-solid fa-arrow-right ml-2" />
          </Button>
        </div>
      </div>
    </motion.div>
  );
}
