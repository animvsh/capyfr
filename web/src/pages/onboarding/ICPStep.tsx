import { useState } from "react";
import { Button } from "@/components/ui/button";
import { motion } from "framer-motion";

interface ICPStepProps {
  data: {
    targetIndustries: string[];
    targetCompanySizes: string[];
    targetTitles: string[];
    targetLocations: string[];
    painPoints: string;
  };
  onNext: (data: {
    targetIndustries: string[];
    targetCompanySizes: string[];
    targetTitles: string[];
    targetLocations: string[];
    painPoints: string;
  }) => void;
  onBack: () => void;
}

const INDUSTRIES = [
  "Technology",
  "Healthcare",
  "Finance",
  "Manufacturing",
  "Retail",
  "Education",
  "Real Estate",
  "Legal",
  "Consulting",
  "Other",
];

const COMPANY_SIZES = [
  "1-10 employees",
  "11-50 employees",
  "51-200 employees",
  "201-500 employees",
  "500+ employees",
  "Enterprise (1000+)",
];

const TITLES = [
  "CEO/Founder",
  "VP of Sales",
  "Sales Manager",
  "Marketing Director",
  "Head of Growth",
  "Product Manager",
  "Operations",
  "Other",
];

const LOCATIONS = [
  "United States",
  "Canada",
  "United Kingdom",
  "Europe",
  "Australia",
  "Asia Pacific",
  "Latin America",
  "Global",
];

export function ICPStep({ data, onNext, onBack }: ICPStepProps) {
  const [targetIndustries, setTargetIndustries] = useState<string[]>(data.targetIndustries);
  const [targetCompanySizes, setTargetCompanySizes] = useState<string[]>(data.targetCompanySizes);
  const [targetTitles, setTargetTitles] = useState<string[]>(data.targetTitles);
  const [targetLocations, setTargetLocations] = useState<string[]>(data.targetLocations);
  const [painPoints, setPainPoints] = useState(data.painPoints);

  const toggleSelection = (value: string, current: string[], setter: (val: string[]) => void) => {
    if (current.includes(value)) {
      setter(current.filter((v) => v !== value));
    } else {
      setter([...current, value]);
    }
  };

  const handleSubmit = () => {
    onNext({
      targetIndustries,
      targetCompanySizes,
      targetTitles,
      targetLocations,
      painPoints,
    });
  };

  const isValid = targetIndustries.length > 0 && targetTitles.length > 0;

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -20 }}
      className="bg-white rounded-2xl shadow-xl p-8"
    >
      <div className="text-center mb-8">
        <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-gradient-to-br from-indigo-500 to-purple-500 text-white mb-6">
          <i className="fa-solid fa-bullseye text-2xl" />
        </div>
        <h1 className="text-3xl font-bold mb-2">Define your ideal customer</h1>
        <p className="text-gray-600">Who are you trying to reach?</p>
      </div>

      <div className="space-y-6">
        {/* Industries */}
        <div>
          <label className="block text-sm font-semibold mb-3">
            Target Industries <span className="text-red-500">*</span>
          </label>
          <div className="flex flex-wrap gap-2">
            {INDUSTRIES.map((industry) => (
              <button
                key={industry}
                type="button"
                onClick={() => toggleSelection(industry, targetIndustries, setTargetIndustries)}
                className={`px-4 py-2 rounded-full text-sm font-medium transition-all ${
                  targetIndustries.includes(industry)
                    ? "bg-gradient-to-r from-indigo-500 to-purple-500 text-white"
                    : "bg-gray-100 text-gray-700 hover:bg-gray-200"
                }`}
              >
                {industry}
              </button>
            ))}
          </div>
        </div>

        {/* Company Sizes */}
        <div>
          <label className="block text-sm font-semibold mb-3">Company Size</label>
          <div className="flex flex-wrap gap-2">
            {COMPANY_SIZES.map((size) => (
              <button
                key={size}
                type="button"
                onClick={() => toggleSelection(size, targetCompanySizes, setTargetCompanySizes)}
                className={`px-4 py-2 rounded-full text-sm font-medium transition-all ${
                  targetCompanySizes.includes(size)
                    ? "bg-gradient-to-r from-indigo-500 to-purple-500 text-white"
                    : "bg-gray-100 text-gray-700 hover:bg-gray-200"
                }`}
              >
                {size}
              </button>
            ))}
          </div>
        </div>

        {/* Titles */}
        <div>
          <label className="block text-sm font-semibold mb-3">
            Target Titles <span className="text-red-500">*</span>
          </label>
          <div className="flex flex-wrap gap-2">
            {TITLES.map((title) => (
              <button
                key={title}
                type="button"
                onClick={() => toggleSelection(title, targetTitles, setTargetTitles)}
                className={`px-4 py-2 rounded-full text-sm font-medium transition-all ${
                  targetTitles.includes(title)
                    ? "bg-gradient-to-r from-indigo-500 to-purple-500 text-white"
                    : "bg-gray-100 text-gray-700 hover:bg-gray-200"
                }`}
              >
                {title}
              </button>
            ))}
          </div>
        </div>

        {/* Locations */}
        <div>
          <label className="block text-sm font-semibold mb-3">Target Locations</label>
          <div className="flex flex-wrap gap-2">
            {LOCATIONS.map((location) => (
              <button
                key={location}
                type="button"
                onClick={() => toggleSelection(location, targetLocations, setTargetLocations)}
                className={`px-4 py-2 rounded-full text-sm font-medium transition-all ${
                  targetLocations.includes(location)
                    ? "bg-gradient-to-r from-indigo-500 to-purple-500 text-white"
                    : "bg-gray-100 text-gray-700 hover:bg-gray-200"
                }`}
              >
                {location}
              </button>
            ))}
          </div>
        </div>

        {/* Pain Points */}
        <div>
          <label className="block text-sm font-semibold mb-3">
            What's their biggest pain point?
          </label>
          <textarea
            placeholder="e.g., They struggle to generate qualified leads consistently..."
            value={painPoints}
            onChange={(e) => setPainPoints(e.target.value)}
            rows={3}
            className="w-full px-4 py-3 border-2 border-gray-200 rounded-xl focus:border-indigo-500 focus:outline-none resize-none"
          />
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
            disabled={!isValid}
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
