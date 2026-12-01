import { motion } from "framer-motion";
import { Star, Quote } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useLanguage } from "@/context/LanguageContext";
import { supabase } from "@/integrations/supabase/client";
import { toPublicReview, type PublicReview } from "@/lib/public-reviews";

const MAX_SHOWN = 6;

/**
 * Real, approved product reviews only. Shows the most recent approved reviews (no cherry-picking).
 * Renders NOTHING when there are no approved reviews or the query fails, so the page never shows
 * invented testimonials.
 */
export const CustomerReviews = () => {
  const { t } = useLanguage();

  const { data: reviews = [] } = useQuery({
    queryKey: ["home-approved-reviews"],
    queryFn: async (): Promise<PublicReview[]> => {
      const { data, error } = await supabase
        .from("product_reviews")
        .select("id, rating, review_text, created_at")
        .eq("is_approved", true)
        .order("created_at", { ascending: false })
        .limit(MAX_SHOWN);
      if (error) {
        console.error("[CustomerReviews] query error:", error.message);
        return [];
      }
      return (data ?? []).map(toPublicReview).filter((r): r is PublicReview => r !== null);
    },
    staleTime: 5 * 60_000,
  });

  if (reviews.length === 0) return null;

  return (
    <section className="py-10 sm:py-14">
      <div className="max-w-7xl mx-auto px-4 sm:px-6">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          className="text-center mb-8"
        >
          <h2 className="font-display font-bold text-xl sm:text-2xl text-foreground">
            {t("customerReviews")}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">{t("realReviews")}</p>
        </motion.div>
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
          {reviews.map((review, i) => (
            <motion.div
              key={review.id}
              initial={{ opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: i * 0.08 }}
              className="rounded-2xl border border-border bg-card p-5 relative"
            >
              <Quote className="absolute top-4 right-4 w-6 h-6 text-primary/10" />
              <div
                className="flex items-center gap-0.5 mb-3"
                aria-label={`${review.rating} of 5 stars`}
              >
                {Array.from({ length: review.rating }).map((_, j) => (
                  <Star key={j} className="w-3.5 h-3.5 text-amber-400 fill-amber-400" />
                ))}
              </div>
              <p className="text-sm text-muted-foreground leading-relaxed">
                &ldquo;{review.text}&rdquo;
              </p>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
};
