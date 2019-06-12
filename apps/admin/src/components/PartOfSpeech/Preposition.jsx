import React from "react";
import { Link } from "react-router-dom";
import uuid from "uuid";
import { capitalizeFirstLetter } from "../../utils/stringUtils";
import { urlValidator } from "../../utils/httpUtils";
import DataList from "../DataList";
import PropTypes from "prop-types";

const Preposition = props => {
  const noLinks = props.link
    .map(item => {
      if (item.text === "" && item.url === "") {
        return false;
      }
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
        </div>
        <div className="pos__container-item--grow">
          <DataList
            list={
              props.grammaticalcase === "Two Way"
                ? { type: "Dative and Accusative" }
                : { type: props.grammaticalcase }
            }
          />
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
              props.controlAddWord("preposition", props.id, props.spelling)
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
                pos: "Preposition",
                links: !noLinks && props.link,
                grammaticalcase: capitalizeFirstLetter(props.grammaticalcase)
              }
            }}
          >
            Edit
          </Link>
          <button
            className="negative-btn--high-contrast bold--md pos__btn"
            onClick={() =>
              props.controlDeletion("preposition", props.id, props.index)
            }
          >
            Delete
          </button>
        </div>
      )}
    </section>
  );
};

Preposition.propTypes = {
  controlDeletion: PropTypes.func,
  controlAddWord: PropTypes.func,
  disabledAddWordBTN: PropTypes.bool,
  index: PropTypes.number.isRequired
};

export default Preposition;
