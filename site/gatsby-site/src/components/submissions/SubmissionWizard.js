import useToastContext, { SEVERITY } from 'hooks/useToast';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { Formik, useFormikContext, validateYupSchema, yupToFormErrors } from 'formik';
import { Button } from 'flowbite-react';
import { getCloudinaryPublicID } from 'utils/cloudinary';
import StepOne, { stepOneValidationSchema } from '../forms/SubmissionWizard/StepOne';
import StepTwo, { stepTwoValidationSchema } from '../forms/SubmissionWizard/StepTwo';
import StepThree, {
  stepThreeValidationSchema,
  withEntityLists,
} from '../forms/SubmissionWizard/StepThree';
import SubmissionButton from '../forms/SubmissionWizard/SubmissionButton';
import { useUserContext } from 'contexts/UserContext';

const SCHEMAS = [stepOneValidationSchema, stepTwoValidationSchema, stepThreeValidationSchema];

/** Step three is about the new incident, so only a report of a new incident has it. */
export const hasStepThree = (values) =>
  !!values.is_incident_report && !(values.incident_ids?.length > 0);

/** The steps that apply to `values`, by index */
const stepsFor = (values) => (hasStepThree(values) ? [0, 1, 2] : [0, 1]);

/** A step's validation errors for `values`, as Formik holds them */
const stepErrors = async (step, values) => {
  try {
    await validateYupSchema(values, SCHEMAS[step]);

    return {};
  } catch (error) {
    return yupToFormErrors(error);
  }
};

const touchedFor = (errors) => Object.fromEntries(Object.keys(errors).map((key) => [key, true]));

/** The single submit button of "Expand all", which checks every step at once */
const ExpandedSubmit = ({ submit }) => {
  const { values, validateForm, setTouched } = useFormikContext();

  const [invalid, setInvalid] = useState(false);

  const [submitting, setSubmitting] = useState(false);

  return (
    <div className="flex flex-col items-end gap-2 mb-6">
      <SubmissionButton
        data-cy="submit-expanded"
        disabled={submitting}
        onClick={async () => {
          const errors = await validateForm();

          setInvalid(Object.keys(errors).length > 0);

          if (Object.keys(errors).length > 0) {
            setTouched(touchedFor(errors));

            return;
          }

          setSubmitting(true);

          try {
            await submit(values);
          } catch (error) {
            // The wizard shows the failure
          } finally {
            setSubmitting(false);
          }
        }}
      />
      {invalid && (
        <div className="text-danger">
          <Trans ns="validation">Please review. Some data is missing.</Trans>
        </div>
      )}
    </div>
  );
};

const SubmissionWizard = ({
  submitForm,
  initialValues,
  urlFromQueryString,
  submissionReset,
  setSavingInLocalStorage,
  scrollToTop,
}) => {
  const [data, setData] = useState(initialValues);

  const addToast = useToastContext();

  const { t } = useTranslation(['submit']);

  useEffect(() => {
    setData({ ...initialValues });
  }, [initialValues]);

  const [currentStep, setCurrentStep] = useState(0);

  // All three steps on one page, in one form. SEE: #4051
  const [expanded, setExpanded] = useState(false);

  // The form on the page: the current step's, or the expanded one
  const formRef = useRef(null);

  // The errors of a step the visitor is sent back to on submitting, shown when it opens
  const [revealed, setRevealed] = useState(null);

  /** The submission so far, with what is in the form on the page */
  const currentValues = () => ({ ...data, ...(formRef.current?.values || {}) });

  const [steps, setSteps] = useState([]);

  const [submissionFailed, setSubmissionFailed] = useState(false);

  const [submissionComplete, setSubmissionComplete] = useState(false);

  const [parsingNews, setParsingNews] = useState(false);

  const handleNextStep = async (newData, final = false) => {
    setSubmissionFailed(false);
    setSubmissionComplete(false);
    setData((prev) => ({ ...prev, ...newData }));
    setRevealed(null);

    if (final) {
      // The steps can be visited in any order (SEE: #4066), so the ones not on the page may be
      // incomplete. The first of those opens, with its errors shown, instead of submitting.
      const values = { ...data, ...newData };

      for (const step of stepsFor(values)) {
        const errors = await stepErrors(step, values);

        if (Object.keys(errors).length > 0) {
          setRevealed({ step, errors, touched: touchedFor(errors) });
          setExpanded(false);
          setCurrentStep(step);
          scrollToTop();

          addToast({
            message: t('Please complete this step before submitting.'),
            severity: SEVERITY.warning,
          });

          return;
        }
      }

      try {
        await submitForm({ ...data, ...newData });
        setSubmissionComplete(true);
      } catch (error) {
        setTimeout(() => {
          setSubmissionFailed(true);
        }, 0);
        throw error;
      }
      setCurrentStep(0);
    } else {
      setCurrentStep((prev) => prev + 1);
    }

    scrollToTop();
  };

  const handlePreviousStep = (newData) => {
    setData((prev) => ({ ...prev, ...newData }));
    setRevealed(null);
    scrollToTop();
    setCurrentStep((prev) => prev - 1);
  };

  /** Opens a step without checking the one on the page, keeping what was entered. SEE: #4066 */
  const goToStep = (step) => {
    setData(currentValues());
    setRevealed(null);
    setCurrentStep(step);
  };

  const toggleExpanded = () => {
    const values = currentValues();

    setData(values);
    setRevealed(null);

    if (expanded) {
      // Back to the steps, at one that applies to what was entered
      setCurrentStep((step) => Math.min(step, stepsFor(values).length - 1));
    }

    setExpanded(!expanded);
  };

  const stepNames = [
    t('Step 1 - main information'),
    t('Step 2 - additional information'),
    t('Step 3 - Tell us more about the incident'),
  ];

  const navigation = (values) => (
    <nav
      aria-label={t('Submission steps')}
      className="flex flex-wrap items-center gap-2 mt-6"
      data-cy="submission-steps"
    >
      {!expanded &&
        stepNames.map((name, step) => (
          <Button
            key={step}
            size="xs"
            color={step === currentStep ? 'info' : 'light'}
            aria-current={step === currentStep ? 'step' : undefined}
            disabled={!stepsFor(values).includes(step)}
            onClick={() => step !== currentStep && goToStep(step)}
            data-cy={`go-to-step-${step + 1}`}
          >
            {name}
          </Button>
        ))}
      <Button
        size="xs"
        color="light"
        className="ml-auto"
        onClick={toggleExpanded}
        data-cy="expand-steps"
      >
        {expanded ? t('Show one step at a time') : t('Expand all')}
      </Button>
    </nav>
  );

  const { loading, user } = useUserContext();

  const parseNewsUrl = useCallback(
    async (newsUrl) => {
      setParsingNews(true);

      try {
        const url = `/api/parseNews?url=${encodeURIComponent(newsUrl)}`;

        const response = await fetch(url);

        if (!response.ok) {
          let errorText = 'Parser error';

          let responseErrorText = null;

          try {
            responseErrorText = await response.text();
          } catch (e) {
            responseErrorText = 'Could not read parser error:' + '\n\n' + e.message;
          }

          if (responseErrorText) {
            errorText += '\n\n' + responseErrorText;
          }
          throw new Error(errorText);
        }

        const news = await response.json();

        addToast({
          message: (
            <Trans>Please verify all information programmatically pulled from the report</Trans>
          ),
          severity: SEVERITY.info,
        });

        const cloudinary_id = getCloudinaryPublicID(news.image_url);

        const newValues = {
          ...data,
          ...news,
          url: newsUrl,
          cloudinary_id,
        };

        if (!loading && user) {
          newValues.user = { link: user.id };

          if (user.first_name && user.last_name) {
            newValues.submitters = [`${user.first_name} ${user.last_name}`];
          }
        }

        for (const key of [
          'tags',
          'authors',
          'submitters',
          'developers',
          'deployers',
          'harmed_parties',
        ]) {
          if (newValues[key] && !Array.isArray(newValues[key])) {
            newValues[key] = [newValues[key]];
          }
        }

        setData(newValues);
      } catch (e) {
        const message = e.message.startsWith('Parser error')
          ? t(
              `Error fetching news. Scraping was blocked by {{newsUrl}}. Please enter the text manually.`,
              { newsUrl }
            )
          : t(`Error reaching news info endpoint, please try again in a few seconds.`);

        addToast({
          message: <>{message}</>,
          severity: SEVERITY.danger,
          error: e,
        });
      }

      setParsingNews(false);
    },
    [data]
  );

  const validateAndSubmitForm = async (
    last = false,
    setIsSubmitting,
    isValid,
    validateForm,
    setFieldTouched,
    values,
    submitForm
  ) => {
    setIsSubmitting(true);
    if (!isValid) {
      const invalidFields = await validateForm();

      Object.keys(invalidFields).map((key) => {
        setFieldTouched(key, true);
      });
      setIsSubmitting(false);
    } else {
      submitForm(values, last);
    }
  };

  useEffect(() => {
    const steps = [
      <StepOne
        key={'submission-step-1'}
        formRef={formRef}
        navigation={navigation}
        revealed={revealed?.step === 0 ? revealed : null}
        next={handleNextStep}
        data={data}
        name={t('Step 1 - main information')}
        parseNewsUrl={parseNewsUrl}
        parsingNews={parsingNews}
        validateAndSubmitForm={validateAndSubmitForm}
        submissionFailed={submissionFailed}
        submissionComplete={submissionComplete}
        urlFromQueryString={urlFromQueryString}
        submissionReset={submissionReset}
        setSavingInLocalStorage={setSavingInLocalStorage}
      />,
      <StepTwo
        key={'submission-step-2'}
        formRef={formRef}
        navigation={navigation}
        revealed={revealed?.step === 1 ? revealed : null}
        next={handleNextStep}
        previous={handlePreviousStep}
        data={data}
        name={t('Step 2 - additional information')}
        validateAndSubmitForm={validateAndSubmitForm}
        submissionFailed={submissionFailed}
        submissionComplete={submissionComplete}
        submissionReset={submissionReset}
        setSavingInLocalStorage={setSavingInLocalStorage}
      />,
      <StepThree
        key={'submission-step-3'}
        formRef={formRef}
        navigation={navigation}
        revealed={revealed?.step === 2 ? revealed : null}
        next={handleNextStep}
        previous={handlePreviousStep}
        data={data}
        name={t('Step 3 - Tell us more about the incident')}
        validateAndSubmitForm={validateAndSubmitForm}
        submissionFailed={submissionFailed}
        submissionComplete={submissionComplete}
        submissionReset={submissionReset}
        setSavingInLocalStorage={setSavingInLocalStorage}
      />,
    ].filter(Boolean);

    setSteps(steps);
  }, [
    data,
    submissionFailed,
    parsingNews,
    submissionComplete,
    submissionReset,
    currentStep,
    expanded,
    revealed,
  ]);

  if (expanded) {
    const shared = {
      data,
      validateAndSubmitForm,
      submissionFailed,
      submissionComplete,
      submissionReset,
      setSavingInLocalStorage,
      sharedForm: true,
    };

    return (
      <Formik
        innerRef={formRef}
        initialValues={withEntityLists(data)}
        validate={async (values) => {
          const errors = await Promise.all(
            stepsFor(values).map((step) => stepErrors(step, values))
          );

          return Object.assign({}, ...errors);
        }}
        onSubmit={() => {}}
        enableReinitialize
      >
        {({ values }) => (
          <div data-cy="expanded-submission">
            {navigation(values)}
            <StepOne
              {...shared}
              name={stepNames[0]}
              parseNewsUrl={parseNewsUrl}
              parsingNews={parsingNews}
              urlFromQueryString={urlFromQueryString}
            />
            <StepTwo {...shared} name={stepNames[1]} />
            {hasStepThree(values) && <StepThree {...shared} name={stepNames[2]} />}
            <ExpandedSubmit submit={(values) => handleNextStep(values, true)} />
          </div>
        )}
      </Formik>
    );
  }

  return <div>{steps[currentStep]}</div>;
};

export default SubmissionWizard;
