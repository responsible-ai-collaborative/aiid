import React from 'react';
import { Carousel } from 'flowbite-react';
import bb, { donut } from 'billboard.js';
import BillboardJS from '@billboard.js/react';
import { LocalizedLink } from 'plugins/gatsby-theme-i18n';

import { CarouselLeftArrow, CarouselRightArrow } from 'elements/Carousel';
import { useTranslation } from 'react-i18next';

// `categoryCounts` is { [axis]: { [category]: count } }, built with the page
// (SEE: src/utils/taxonomyCharts.js). One chart per axis, in that order.
const TaxonomyGraphCarousel = ({ namespace, categoryCounts }) => {
  const { t } = useTranslation();

  return (
    categoryCounts && (
      <div className="h-96 dark">
        <Carousel
          slide={false}
          leftControl={<CarouselLeftArrow />}
          rightControl={<CarouselRightArrow />}
        >
          {Object.keys(categoryCounts).map((axis, index) => {
            const columns = Object.keys(categoryCounts[axis])
              .map((category) => [t(category), categoryCounts[axis][category]])
              .sort((a, b) => (a[0] == 'All Others' ? 1 : b[0] == 'All Others' ? -1 : b[1] - a[1]));

            const options = {
              data: {
                columns,
                type: donut(),
                onclick: (column) => {
                  if (column.name == 'All Others') {
                    window.open('/apps/discover');
                  } else {
                    window.open(
                      '/apps/discover?classifications=' + [namespace, axis, column.name].join(':')
                    );
                  }
                },
              },
              interaction: {
                enabled: false,
              },
            };

            return (
              <div key={index} className="h-96">
                <h3 className="text-base text-center">{t(axis)}</h3>
                <LocalizedLink
                  to={`/taxonomies/${namespace.toLowerCase()}#field-${encodeURIComponent(axis)}`}
                  className="h-96"
                >
                  <BillboardJS bb={bb} options={{ ...options }} style={{ height: '20rem' }} />
                </LocalizedLink>
              </div>
            );
          })}
        </Carousel>
      </div>
    )
  );
};

export default TaxonomyGraphCarousel;
