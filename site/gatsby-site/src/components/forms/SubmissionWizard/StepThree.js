import { Button } from 'flowbite-react';
import { Formik, Form, useFormikContext } from 'formik';
import React, { useEffect, useRef, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import TextInputGroup from '../TextInputGroup';
import * as yup from 'yup';
import StepContainer from './StepContainer';
import { graphql, useStaticQuery } from 'gatsby';
import TagsInputGroup from '../TagsInputGroup';
import { useUserContext } from 'contexts/UserContext';
import FieldContainer from './FieldContainer';
import {
  faHandPointRight,
  faCode,
  faBolt,
  faAlignLeft,
  faPenNib,
  faTenge,
  faGear,
} from '@fortawesome/free-solid-svg-icons';
import debounce from 'debounce';
import UsersInputGroup from '../UsersInputGroup';
import SubmissionButton from './SubmissionButton';
import { writeStoredJSON } from 'utils/storage';

export const stepThreeValidationSchema = yup.object().shape({
  incident_title: yup.string(),
  incident_editors: yup.array().of(yup.string()).nullable(),
  description: yup
    .string()
    .matches(/^[\s\S]{3,}$/, {
      excludeEmptyString: true,
      message: 'Description must have at least 3 characters',
    })
    .matches(/^[\s\S]{3,500}$/, {
      excludeEmptyString: true,
      message: "Description can't be longer than 500 characters",
    })
    .nullable(),
  developers: yup
    .array()
    .of(
      yup.mixed().test({
        name: 'string-or-object',
        message: 'Each alleged developer must have at least 3 characters and less than 200',
        test(value) {
          if (typeof value === 'string') {
            return value.length >= 3 && value.length < 200;
          }
          if (typeof value === 'object' && value !== null && 'label' in value) {
            return (
              typeof value.label === 'string' && value.label.length >= 3 && value.label.length < 200
            );
          }
          return false; // Invalid if neither condition is met
        },
      })
    )
    .nullable(),
  deployers: yup
    .array()
    .of(
      yup.mixed().test({
        name: 'string-or-object',
        message: 'Each alleged deployer must have at least 3 characters and less than 200',
        test(value) {
          if (typeof value === 'string') {
            return value.length >= 3 && value.length < 200;
          }
          if (typeof value === 'object' && value !== null && 'label' in value) {
            return (
              typeof value.label === 'string' && value.label.length >= 3 && value.label.length < 200
            );
          }
          return false; // Invalid if neither condition is met
        },
      })
    )
    .nullable(),
  harmed_parties: yup
    .array()
    .of(
      yup.mixed().test({
        name: 'string-or-object',
        message: 'Each alleged Harmed parties must have at least 3 characters and less than 200',
        test(value) {
          if (typeof value === 'string') {
            return value.length >= 3 && value.length < 200;
          }
          if (typeof value === 'object' && value !== null && 'label' in value) {
            return (
              typeof value.label === 'string' && value.label.length >= 3 && value.label.length < 200
            );
          }
          return false; // Invalid if neither condition is met
        },
      })
    )
    .nullable(),
  implicated_systems: yup
    .array()
    .of(
      yup.mixed().test({
        name: 'string-or-object',
        message:
          'Each alleged Implicated AI system must have at least 3 characters and less than 200',
        test(value) {
          if (typeof value === 'string') {
            return value.length >= 3 && value.length < 200;
          }
          if (typeof value === 'object' && value !== null && 'label' in value) {
            return (
              typeof value.label === 'string' && value.label.length >= 3 && value.label.length < 200
            );
          }
          return false; // Invalid if neither condition is met
        },
      })
    )
    .nullable(),
});

/** Step three's entity fields as lists, as its form expects them. */
export const withEntityLists = (data) => ({
  ...data,
  developers: data.developers || [],
  deployers: data.deployers || [],
  harmed_parties: data.harmed_parties || [],
  implicated_systems: data.implicated_systems || [],
});

const StepThree = (props) => {
  const [data, setData] = useState(props.data);

  const handleSubmit = (values) => {
    props.next(values, true);
  };

  useEffect(() => {
    setData({ ...props.data });
  }, [props.data]);

  const staticQueryData = useStaticQuery(graphql`
    query SubmissionFormQuery {
      allMongodbAiidprodEntities {
        nodes {
          name
        }
      }
    }
  `);

  const entityNames = staticQueryData.allMongodbAiidprodEntities.nodes
    .map((node) => node.name)
    .sort();

  const details = (
    <FormDetails
      sharedForm={props.sharedForm}
      data={data}
      previous={props.previous}
      schema={stepThreeValidationSchema}
      submitForm={handleSubmit}
      validateAndSubmitForm={props.validateAndSubmitForm}
      submissionFailed={props.submissionFailed}
      entityNames={entityNames}
      setSavingInLocalStorage={props.setSavingInLocalStorage}
      submissionComplete={props.submissionComplete}
      submissionReset={props.submissionReset}
    />
  );

  // In "Expand all" the wizard holds one form for every step. SEE: SubmissionWizard.js
  if (props.sharedForm) {
    return (
      <StepContainer name={props.name} childClassName="p-6">
        {details}
      </StepContainer>
    );
  }

  return (
    <Formik
      innerRef={props.formRef}
      initialValues={withEntityLists(data)}
      initialErrors={props.revealed?.errors}
      initialTouched={props.revealed?.touched}
      onSubmit={() => {}}
      validationSchema={stepThreeValidationSchema}
      enableReinitialize
    >
      {({ values }) => (
        <>
          {props.navigation?.(values)}
          <StepContainer name={props.name} childClassName="p-6">
            {details}
          </StepContainer>
        </>
      )}
    </Formik>
  );
};

const FormDetails = ({
  sharedForm,
  data,
  previous,
  schema,
  submitForm,
  validateAndSubmitForm,
  submissionFailed,
  submissionComplete,
  submissionReset,
  entityNames,
  setSavingInLocalStorage,
}) => {
  const { t } = useTranslation(['submit']);

  const [isSubmitting, setIsSubmitting] = useState(false);

  const [submitCount, setSubmitCount] = useState(0);

  const [entityNamesList, setEntityNamesList] = useState(entityNames);

  const { isRole } = useUserContext();

  const {
    values,
    errors,
    touched,
    handleChange,
    handleBlur,
    setFieldTouched,
    isValid,
    validateForm,
    resetForm,
  } = useFormikContext();

  useEffect(() => {
    // Only this step's fields: in "Expand all" the form holds the other steps' too.
    Object.keys(errors)
      .filter((key) => key in schema.fields)
      .map((key) => {
        setFieldTouched(key, true);
      });
  }, [data, errors]);

  useEffect(() => {
    if (submissionFailed || submissionComplete || submissionReset.reset) {
      setIsSubmitting(false);
      setSubmitCount(0);
    }

    if (submissionComplete || submissionReset.reset) {
      resetForm();
    }
  }, [submissionFailed, submissionComplete, submissionReset]);

  const handleEntityChange = (values) => {
    // Update entityNamesList with adding values that are not in entityNamesList
    const newEntityNamesList = values
      .filter((value) => {
        if (!value.label) {
          return !entityNamesList.includes(value) && value.length > 2 && value.length < 200;
        }
        return (
          !entityNamesList.includes(value?.label) &&
          value?.label.length > 2 &&
          value?.label.length < 200
        );
      })
      .map((entity) => {
        if (entity.label) {
          return entity.label;
        } else {
          return entity;
        }
      });

    setEntityNamesList([...entityNamesList, ...newEntityNamesList]);
  };

  const saveInLocalStorage = useRef(
    debounce((values) => {
      writeStoredJSON('formValues', values);
      setSavingInLocalStorage(false);
    }, 1000)
  ).current;

  useEffect(() => {
    // Save form values to local storage when form values change
    setSavingInLocalStorage(true);
    saveInLocalStorage(values);
  }, [values]);

  return (
    <>
      <Form>
        {data.incident_ids.length == 0 && (
          <>
            {/* Every submitter can propose a title for the new incident; editors review it in the
                submission queue before it is published. SEE: #4197 */}
            <FieldContainer>
              <TextInputGroup
                name="incident_title"
                label={t('Incident Title', { ns: 'variants' })}
                icon={faTenge}
                placeholder={t('Incident Title', { ns: 'variants' })}
                schema={schema}
                handleChange={handleChange}
                handleBlur={handleBlur}
                touched={touched}
                values={values}
                errors={errors}
              />
            </FieldContainer>

            <FieldContainer>
              <TextInputGroup
                name="description"
                label={t('Description')}
                type="textarea"
                as="textarea"
                placeholder={t('Incident Description')}
                rows={3}
                schema={schema}
                icon={faAlignLeft}
                handleChange={handleChange}
                handleBlur={handleBlur}
                touched={touched}
                values={values}
                errors={errors}
              />
            </FieldContainer>

            {isRole('incident_editor') && (
              <FieldContainer>
                <UsersInputGroup
                  name="incident_editors"
                  label={t('Editors', { ns: 'translation' })}
                  placeholder={t('Editors', { ns: 'translation' })}
                  icon={faPenNib}
                  schema={schema}
                  errors={errors}
                />
              </FieldContainer>
            )}

            <FieldContainer data-testid="deployers-input">
              <TagsInputGroup
                name="deployers"
                label={t('Alleged deployer of AI system')}
                icon={faHandPointRight}
                placeholder={t('Who employed or was responsible for the technology?')}
                className="mt-3"
                schema={schema}
                options={entityNamesList}
                handleChange={handleEntityChange}
                handleBlur={handleBlur}
                touched={touched}
                values={values}
                errors={errors}
                splitChar={null}
              />
            </FieldContainer>

            <FieldContainer data-testid="developers-input">
              <TagsInputGroup
                name="developers"
                label={t('Alleged developer of AI system')}
                icon={faCode}
                placeholder={t('Who created or built the technology involved in the incident?')}
                className="mt-3"
                schema={schema}
                options={entityNamesList}
                handleChange={handleEntityChange}
                handleBlur={handleBlur}
                touched={touched}
                values={values}
                errors={errors}
                splitChar={null}
              />
            </FieldContainer>

            <FieldContainer data-testid="harmed_parties-input">
              <TagsInputGroup
                name="harmed_parties"
                label={t('Alleged harmed or nearly harmed parties')}
                icon={faBolt}
                placeholder={t('Who experienced negative impacts?')}
                className="mt-3"
                schema={schema}
                options={entityNamesList}
                handleChange={handleEntityChange}
                handleBlur={handleBlur}
                touched={touched}
                values={values}
                errors={errors}
                splitChar={null}
              />
            </FieldContainer>

            <FieldContainer data-testid="implicated_systems-input">
              <TagsInputGroup
                name="implicated_systems"
                label={t('Implicated Systems')}
                icon={faGear}
                placeholder={t('What systems were involved in the incident?')}
                className="mt-3"
                schema={schema}
                options={entityNamesList}
                handleChange={handleEntityChange}
                handleBlur={handleBlur}
                touched={touched}
                values={values}
                errors={errors}
                splitChar={null}
              />
            </FieldContainer>
          </>
        )}

        {/* The wizard's own submit button replaces these in "Expand all" */}
        {!sharedForm && (
          <>
            <div className="flex justify-between mt-8">
              <Button
                type="button"
                color={'light'}
                disabled={isSubmitting}
                onClick={() => previous(values)}
              >
                <svg
                  aria-hidden="true"
                  className="mr-2 w-5 h-5"
                  fill="currentColor"
                  viewBox="0 0 20 20"
                  xmlns="http://www.w3.org/2000/svg"
                >
                  <path
                    fillRule="evenodd"
                    d="M7.707 14.707a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414l4-4a1 1 0 011.414 1.414L5.414 9H17a1 1 0 110 2H5.414l2.293 2.293a1 1 0 010 1.414z"
                    clipRule="evenodd"
                  ></path>
                </svg>
                <Trans>Previous</Trans>
              </Button>

              <SubmissionButton
                type="submit"
                data-cy="submit-step-3"
                disabled={isSubmitting}
                onClick={() => {
                  setSubmitCount(submitCount + 1);
                  validateAndSubmitForm(
                    false,
                    setIsSubmitting,
                    isValid,
                    validateForm,
                    setFieldTouched,
                    values,
                    submitForm
                  );
                }}
              />
            </div>
          </>
        )}
      </Form>
      {!sharedForm && !isValid && submitCount > 0 && (
        <div className="text-danger">
          <Trans ns="validation">Please review. Some data is missing.</Trans>
        </div>
      )}
    </>
  );
};

export default StepThree;
