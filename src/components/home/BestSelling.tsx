import { SectionTitleBand } from "@/components/home/SectionTitleBand";
import { SolarBestSellingPanel, type SolarCategoryLink } from "@/components/home/SolarBestSellingPanel";
import type { Product, SiteContentData } from "@/types";

export function BestSelling({
  content,
  products,
  solarCategories,
}: {
  content: SiteContentData["bestSelling"];
  /** Dynamic Solar System best-seller pool (six rotating picks). */
  products: Product[];
  /** Solar System subcategories, in display order, for the hierarchy list. */
  solarCategories: SolarCategoryLink[];
}) {
  return (
    <section id="best-selling" className="pt-16 lg:pt-[98px]">
      <SectionTitleBand>{content.title}</SectionTitleBand>
      <div className="container-page mt-4">
        <SolarBestSellingPanel
          banner={content.banner}
          categories={solarCategories}
          initialProducts={products}
        />
      </div>
    </section>
  );
}