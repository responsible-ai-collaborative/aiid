import React from 'react';

// Renders schema.org JSON-LD. "<" is escaped so data can't close the script element.
export default function StructuredData({ data }) {
  return (
    <script type="application/ld+json">{JSON.stringify(data).replace(/</g, '\\u003c')}</script>
  );
}
