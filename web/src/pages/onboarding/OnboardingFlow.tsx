import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { motion, AnimatePresence } from "framer-motion";

// Import step components
import { ProductStep } from "./ProductStep";
import { ICPStep } from "./ICPStep";
import { CompanyStep } from "./CompanyStep";
import { ConfirmationStep } from "./ConfirmationStep";

interface OnboardingData {
  productUrl: string;
  productName: string;
  productDescription: string;
  targetIndustries: string[];
  targetCompanySizes: string[];
  targetTitles: string[];
  targetLocations: string[];
  painPoints: string;
  companyName: string;
  companySize: string;
  currentMethods: string;
}

const slideVariants = {
  enter: (direction: number) => ({
    x: direction > 0 ? 1000 : -1000,
    opacity: 0,
  }),
  center: {
    x: 0,
    opacity: 1,
  },
  exit: (direction: number) => ({
    x: direction < 0 ? 1000 : -1000,
    opacity: 0,
  }),
};

export default function OnboardingFlow() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [step, setStep] = useState(0);
  const [direction, setDirection] = useState(0);
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<OnboardingData>({
    productUrl: "",
    productName: "",
    productDescription: "",
    targetIndustries: [],
    targetCompanySizes: [],
    targetTitles: [],
    targetLocations: [],
    painPoints: "",
    companyName: "",
    companySize: "",
    currentMethods: "",
  });

  const steps = [
    { title: "Product", component: ProductStep },
    { title: "ICP", component: ICPStep },
    { title: "Company", component: CompanyStep },
    { title: "Confirm", component: ConfirmationStep },
  ];

  const CurrentStepComponent = steps[step].component;

  const handleNext = (stepData?: Partial<OnboardingData>) => {
    if (stepData) {
      setData((prev) => ({ ...prev, ...stepData }));
    }

    if (step < steps.length - 1) {
      setDirection(1);
      setStep((prev) => prev + 1);
    }
  };

  const handleBack = () => {
    if (step > 0) {
      setDirection(-1);
      setStep((prev) => prev - 1);
    }
  };

  const handleSubmit = async () => {
    setLoading(true);
    try {
      // Submit onboarding data
      const { error } = await supabase.from("onboarding_submissions").insert({
        user_id: user?.id,
        email: user?.email,
        product_url: data.productUrl,
        product_name: data.productName,
        product_description: data.productDescription,
        target_industries: data.targetIndustries,
        target_company_sizes: data.targetCompanySizes,
        target_titles: data.targetTitles,
        target_locations: data.targetLocations,
        pain_points: data.painPoints,
        company_name: data.companyName,
        company_size: data.companySize,
        current_methods: data.currentMethods,
        status: "pending",
      });

      if (error) {
        console.error("Error submitting onboarding:", error);
      }

      // Navigate to waitlist status page
      navigate("/waitlist-status");
    } catch (err) {
      console.error("Error submitting onboarding:", err);
    } finally {
      setLoading(false);
    }
  };

  const progress = ((step + 1) / steps.length) * 100;

  return (
    <div className="min-h-screen bg-gradient-to-br from-indigo-50 via-white to-purple-50">
      {/* Header */}
      <header className="border-b border-border bg-white/80 backdrop-blur-sm">
        <div className="container mx-auto px-4 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 bg-gradient-to-br from-indigo-500 to-purple-500 rounded-full flex items-center justify-center">
                <span className="text-xl">🦫</span>
              </div>
              <span className="text-xl font-bold">Capy</span>
            </div>
            <Button variant="ghost" onClick={() => navigate("/")}>
              Exit
            </Button>
          </div>
        </div>
      </header>

      {/* Progress Bar */}
      <div className="w-full bg-gray-200 h-2">
        <motion.div
          className="h-full bg-gradient-to-r from-indigo-500 to-purple-500"
          initial={{ width: 0 }}
          animate={{ width: `${progress}%` }}
          transition={{ duration: 0.3 }}
        />
      </div>

      {/* Step Indicator */}
      <div className="container mx-auto px-4 py-6">
        <div className="flex items-center justify-center gap-2 mb-8">
          {steps.map((s, i) => (
            <React.Fragment key={s.title}>
              <div
                className={`flex items-center justify-center w-10 h-10 rounded-full font-semibold transition-all ${
                  i === step
                    ? "bg-gradient-to-br from-indigo-500 to-purple-500 text-white"
                    : i < step
                    ? "bg-green-500 text-white"
                    : "bg-gray-200 text-gray-500"
                }`}
              >
                {i < step ? <i className="fa-solid fa-check" /> : i + 1}
              </div>
              {i < steps.length - 1 && (
                <div
                  className={`w-8 h-1 rounded ${
                    i < step ? "bg-green-500" : "bg-gray-200"
                  }`}
                />
              )}
            </React.Fragment>
          ))}
        </div>

        {/* Step Content */}
        <div className="max-w-2xl mx-auto">
          <AnimatePresence mode="wait" custom={direction}>
            <motion.div
              key={step}
              custom={direction}
              variants={slideVariants}
              initial="enter"
              animate="center"
              exit="exit"
              transition={{ type: "spring", stiffness: 300, damping: 30 }}
            >
              <CurrentStepComponent
                data={data}
                onNext={handleNext}
                onBack={handleBack}
                onSubmit={handleSubmit}
                loading={loading}
                step={step}
                totalSteps={steps.length}
              />
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}
