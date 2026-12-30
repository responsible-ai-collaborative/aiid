import React, { useEffect } from 'react';
import { navigate } from 'gatsby';
import HeadContent from 'components/HeadContent';
import Link from 'components/ui/Link';
import useLocalizePath from 'components/i18n/useLocalizePath';
import Container from 'elements/Container';

/**
 * The old address of an entity that was merged into another or renamed. The server redirects it
 * (SEE: page-creators/createEntitiesPages.js); this page sends on browsers that reach it from a link
 * inside the site.
 */
const EntityDuplicate = ({ pageContext }) => {
  const { duplicate_entity_id, true_entity_id } = pageContext;

  const localizePath = useLocalizePath();

  useEffect(() => {
    navigate(localizePath({ path: `/entities/${true_entity_id}/` }), { replace: true });
  }, [true_entity_id]);

  return (
    <>
      <div className="titleWrapper">
        <h1>{duplicate_entity_id}</h1>
      </div>
      <div className="styled-main-wrapper">
        <Container>
          This entity is now at <Link to={`/entities/${true_entity_id}/`}>{true_entity_id}</Link>.
        </Container>
      </div>
    </>
  );
};

export const Head = (props) => {
  const {
    location: { pathname },
  } = props;

  const { duplicate_entity_id, true_entity_id } = props.pageContext;

  const metaTitle = 'Entity ' + true_entity_id;

  const metaDescription = 'Entity ' + duplicate_entity_id;

  // The canonical address is the entity's current one, in the same language.
  const path = pathname.replace(`/entities/${duplicate_entity_id}`, `/entities/${true_entity_id}`);

  return <HeadContent path={path} {...{ metaTitle, metaDescription }} />;
};

export default EntityDuplicate;
