import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { motion } from "framer-motion";

interface ProductStepProps {
  data: {
    productUrl: string;
    productName: string;
    productDescription: string;
  };
  onNext: (data: { productUrl: string; productName: string; productDescription: string }) => void;
}

const INDUSTRIES = [
  "SaaS",
  "E-commerce",
  "Agency/Consulting",
  "Fintech",
  "Healthcare",
  "Education",
  "Real Estate",
  "Manufacturing",
  "Other",
];

export function ProductStep({ data, onNext }: ProductStepProps) {
  const [productUrl, setProductUrl] = useState(data.productUrl);
  const [productName, setProductName] = useState(data.productName);
  const [productDescription, setProductDescription] = useState(data.productDescription);

  const handleSubmit = () => {
    onNext({ productUrl, productName, productDescription });
  };

  const isValid = productUrl && productName && productDescription;

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -20 }}
      className="bg-white rounded-2xl shadow-xl p-8"
    >
      <div className="text-center mb-8">
        <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-gradient-to-br from-indigo-500 to-purple-500 text-white mb-6">
          <i className="fa-solid fa-box text-2xl" />
        </div>
        <h1 className="text-3xl font-bold mb-2">Tell us about your product</h1>
        <p className="text-gray-600">Help us understand what you're selling</p>
      </div>

      <div className="space-y-6">
        <div>
          <label className="block text-sm font-semibold mb-2">
            Product Website URL <span className="text-red-500">*</span>
          </label>
          <Input
            type="url"
            placeholder="https://yourcompany.com"
            value={productUrl}
            onChange={(e) => setProductUrl(e.target.value)}
            className="h-12 text-base"
          />
        </div>

        <div>
          <label className="block text-sm font-semibold mb-2">
            Product Name <span className="text-red-500">*</span>
          </label>
          <Input
            type="text"
            placeholder="e.g., Capy AI Sales Assistant"
            value={productName}
            onChange={(e) => setProductName(e.target.value)}
            className="h-12 text-base"
          />
        </div>

        <div>
          <label className="block text-sm font-semibold mb-2">
            What does your product do? <span className="text-red-500">*</span>
          </label>
          <Textarea
            placeholder="Describe your product in 2-3 sentences. What problem does it solve?"
            value={productDescription}
            onChange={(e) => setProductDescription(e.target.value)}
            rows={4}
            className="text-base"
          />
        </div>

        <Button
          onClick={handleSubmit}
          disabled={!isValid}
          className="w-full h-12 text-base font-semibold bg-gradient-to-r from-indigo-500 to-purple-500 hover:from-indigo-600 hover:to-purple-600"
        >
          Continue
          <i className="fa-solid fa-arrow-right ml-2" />
        </Button>
      </div>
    </motion.div>
  );
}
