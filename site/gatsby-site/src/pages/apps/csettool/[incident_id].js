import React, { useEffect, useState } from 'react';
import HeadContent from 'components/HeadContent';
import { useQuery } from '@apollo/client/react';
import ListSkeleton from 'elements/Skeletons/List';
import { FIND_CLASSIFICATION } from '../../../graphql/classifications';
import CsetTable from 'components/classifications/CsetTable';
import { graphql } from 'gatsby';
import ApiLoginRequired from 'components/ui/ApiLoginRequired';
import useApiAccess from 'hooks/useApiAccess';

const allNamespaces = ['CSETv1_Annotator-1', 'CSETv1_Annotator-2', 'CSETv1_Annotator-3'];

// One client-only page for every incident (/apps/csettool/:incident_id). It used to be built once
// per incident and language (7,400 pages) although it shows nothing without a login.
const ToolPage = (props) => {
  const { hasApiAccess, loading: apiAccessLoading } = useApiAccess();

  const {
    params: { incident_id },
    data: { taxa },
  } = props;

  // The page query supplies only the field vocabulary (`taxa`); the annotations
  // themselves come from here, so there is nothing to show without a login.
  // SEE: server/apiAccess.ts
  const { data, loading } = useQuery(FIND_CLASSIFICATION, {
    variables: {
      filter: { incidents: { IN: parseInt(incident_id) }, namespace: { IN: allNamespaces } },
    },
    skip: !hasApiAccess,
  });

  const [tableData, setTableData] = useState([]);

  useEffect(() => {
    if (data?.classifications) {
      const rows = [];

      for (const attribute of taxa.field_list) {
        const row = {
          short_name: attribute.short_name,
          display_type: attribute.display_type,
          field_number: attribute.field_number,
          incident_id: parseInt(incident_id),
        };

        for (const classification of data.classifications) {
          const item = classification.attributes.find((a) => a.short_name == attribute.short_name);

          if (item) {
            const value = JSON.parse(item.value_json);

            row[classification.namespace] = value;
          } else {
            row[classification.namespace] = null;
          }
        }

        rows.push(row);
      }

      rows.push({
        short_name: 'notes',
        ...data.classifications.reduce((acc, obj) => {
          acc[obj.namespace] = obj.notes;
          return acc;
        }, {}),
      });

      setTableData(rows);
    }
  }, [data]);

  // Every read on this page goes through the API, which requires a login
  // (SEE: server/apiAccess.ts), so a logged-out visitor is given the reason
  // instead of an empty page.
  if (!apiAccessLoading && !hasApiAccess) {
    return <ApiLoginRequired />;
  }

  return (
    <div {...props} className="w-full">
      <div className="w-full max-w-full">
        {loading || apiAccessLoading ? (
          <ListSkeleton />
        ) : (
          <>
            {data?.classifications.length > 0 && tableData.length ? (
              <CsetTable
                data={tableData}
                setTableData={setTableData}
                taxa={taxa}
                incident_id={incident_id}
              />
            ) : (
              <div>No classifications found.</div>
            )}
          </>
        )}
      </div>
    </div>
  );
};

export const Head = (props) => {
  const {
    location: { pathname },
  } = props;

  const metaTitle = 'CSET Tool';

  return <HeadContent path={pathname} metaTitle={metaTitle} metaDescription={metaTitle} />;
};

export default ToolPage;

export const query = graphql`
  query CsetToolPageQuery {
    taxa: mongodbAiidprodTaxa(namespace: { eq: "CSETv1" }) {
      field_list {
        short_name
        mongo_type
        display_type
        field_number
      }
    }
  }
`;
