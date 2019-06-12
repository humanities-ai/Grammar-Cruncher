// REACT AND ROUTER
import React from "react";
import { Link } from "react-router-dom";
import uuid from "uuid";
import { capitalizeFirstLetter } from "../../utils/stringUtils";
import { urlValidator } from "../../utils/httpUtils";
import { isEmpty } from "../../utils/objUtils";
import DataList from "../DataList";
import PropTypes from "prop-types";

const pluralityObj = obj => {
  if (isEmpty(obj)) {
    return undefined;
  }

  for (let key in obj) {
    obj[key] = obj[key].substr(obj[key].indexOf(" ") + 1);
  }

  return obj;
};

const Noun = props => {
  const noLinks = props.link
    .map(item => {
      if (item.text === "" && item.url === "") return false;
      return undefined;
    })
    .includes(false);

  return (
    <section className="card block shadow--small mt-25">
      <h3 className="bold--lg">{`${props.index + 1}.`}</h3>
      <div className="pos__container mt-25">
        <div className="pos__container-item--grow mr-25 mb-50">
          <h4 className="bold--md">Definition:</h4>
          <p>{props.definition}</p>
          {!noLinks && (
            <React.Fragment>
              <h4 className="bold--md mt-25">Definition Link(s):</h4>
              <ul className="mt-5">
                {props.link.map((item, index) => (
                  <li key={uuid() + index}>
                    <a
                      className="link-btn--light"
                      href={urlValidator(item.url)}
                      rel="noopener noreferrer"
                      target="_blank"
                    >
                      {item.text}
                    </a>
                  </li>
                ))}
              </ul>
            </React.Fragment>
          )}
          <h4 className="bold--md mt-25">Gender:</h4>
          {props.gender}
          <h4 className="bold--md mt-25">Weak noun:</h4>
          {Number(props.weak) === 0 ? "No" : "Yes"}
        </div>
        <div className="pos__container-item--grow">
          <div className="pos__container">
            {!isEmpty(props.singular) && (
              <div className="mb-50 pos__mr-25">
                <h4 className="bold--md mb-5">Case Singular:</h4>
                <DataList lang="de" list={props.singular} />
              </div>
            )}
            {!isEmpty(props.plural) && (
              <div className="mb-50">
                <h4 className="bold--md mb-5">Case Plural:</h4>
                <DataList lang="de" list={props.plural} />
              </div>
            )}
          </div>
        </div>
      </div>
      {props.controlAddWord && (
        <div className="mt-50 pos__container--right">
          <button
            disabled={props.disabledAddWordBTN}
            className={`
              ${
                props.disabledAddWordBTN
                  ? "disabled-btn"
                  : "primary-btn bold--md"
              }
            `}
            onClick={() =>
              props.controlAddWord("noun", props.id, props.spelling)
            }
          >
            Add Word
          </button>
        </div>
      )}
      {props.controlDeletion && (
        <div className="mt-50 pos__container--right">
          <Link
            className="secondary-btn bold--md pos__btn mr-25"
            to={{
              pathname: `/admin/dictionary/edit/${encodeURIComponent(
                props.spelling
              )}`,
              state: {
                id: props.id,
                spelling: props.spelling,
                definition: props.definition,
                pos: "Noun",
                links: !noLinks && props.link,
                gender: capitalizeFirstLetter(props.gender),
                weak: Number(props.weak),
                singular: pluralityObj(props.singular),
                plural: pluralityObj(props.plural)
              }
            }}
          >
            Edit
          </Link>
          <button
            className="negative-btn--high-contrast bold--md pos__btn"
            onClick={() => props.controlDeletion("noun", props.id, props.index)}
          >
            Delete
          </button>
        </div>
      )}
    </section>
  );
};

Noun.propTypes = {
  controlDeletion: PropTypes.func,
  controlAddWord: PropTypes.func,
  disabledAddWordBTN: PropTypes.bool,
  index: PropTypes.number.isRequired
};

export default Noun;
