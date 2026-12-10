import React from "react";
import { Link } from "react-router-dom";
import uuid from "uuid";
import { capitalizeFirstLetter } from "../../utils/stringUtils";
import { urlValidator } from "../../utils/httpUtils";
import DataList from "../DataList";
import PropTypes from "prop-types";

const Article = props => {
  const noLinks = props.link
    .map(item => {
      if (item.text === "" && item.url === "") return false;
      return undefined;
    })
    .includes(false);

  // A record without case tables (e.g. the seeded "der") has no singular/plural.
  // A missing value counts as empty; an array (the API's "none" shape) is empty too.
  const emptySingularList = !props.singular || props.singular.length !== undefined;
  const emptyPluralList = !props.plural || props.plural.length !== undefined;
  const cap = value =>
    typeof value === "string" ? capitalizeFirstLetter(value) : value;
  const caseOutput = list => {
    const obj = {};

    for (let key in list) {
      if (list[key]) {
        obj[capitalizeFirstLetter(key)] = list[key];
      }
    }

    return obj;
  };

  return (
    <section className="card block shadow--small mt-25">
      <h3 className="bold--lg">
        {`${props.index + 1}: `}
        <span lang="de">{props.spelling}</span>
      </h3>
      <div className="mt-25">
        <table className="datalist mb-50">
          <tbody>
            <tr>
              <th
                className="datalist__header bold--md pl-25 datalist__header--first"
                scope="row"
              >
                Definition:
              </th>
              <td className="datalist__item pl-25 pr-25 datalist__item--first">
                {props.definition}
              </td>
            </tr>

            {!noLinks && (
              <tr>
                <th
                  className="datalist__header bold--md pl-25 pr-25"
                  scope="row"
                >
                  Definition Link(s):
                </th>
                <td className="datalist__item pl-25 pr-25">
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
                </td>
              </tr>
            )}

            <tr>
              <th className="datalist__header bold--md pl-25 pr-25" scope="row">
                Definite:
              </th>
              <td className="datalist__item pl-25 pr-25">
                {Number(props.definite) === 0 ? "No" : "Yes"}
              </td>
            </tr>

            <tr>
              <th className="datalist__header bold--md pl-25 pr-25" scope="row">
                Gender:
              </th>
              <td className="datalist__item pl-25 pr-25">{props.gender}</td>
            </tr>

            <tr>
              <th className="datalist__header bold--md pl-25 pr-25" scope="row">
                Interrogative:
              </th>
              <td className="datalist__item pl-25 pr-25">
                {props.interrogative === "1" ? "True" : "False"}
              </td>
            </tr>

            <tr>
              <th className="datalist__header bold--md pl-25 pr-25" scope="row">
                Number:
              </th>
              <td className="datalist__item pl-25 pr-25">{props.number}</td>
            </tr>

            <tr>
              <th className="datalist__header bold--md pl-25 pr-25" scope="row">
                Person:
              </th>
              <td className="datalist__item pl-25 pr-25">{props.person}</td>
            </tr>

            <tr>
              <th
                className="datalist__header bold--md pl-25 pr-25 datalist__header--last"
                scope="row"
              >
                Proximity:
              </th>
              <td className="datalist__item pl-25 pr-25 datalist__item--last">
                {props.proximity}
              </td>
            </tr>
          </tbody>
        </table>

        {!emptySingularList && (
          <div className="mb-50">
            <h4 className="bold--lg mb-5">Case Singular:</h4>
            <DataList lang="de" list={caseOutput(props.singular)} type="drag" />
          </div>
        )}

        {!emptyPluralList && (
          <div className="mb-50">
            <h4 className="bold--lg mb-5">Case Plural:</h4>
            <DataList lang="de" list={caseOutput(props.plural)} type="drag" />
          </div>
        )}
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
              props.controlAddWord("article", props.id, props.spelling)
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
                pos: "Article",
                links: !noLinks && props.link,
                gender: cap(props.gender),
                grammaticalcase: cap(props.grammaticalcase),
                interrogative: props.interrogative === "1" ? "True" : "False",
                number: cap(props.number),
                definite: Number(props.definite),
                negative: Number(props.negative),
                person: cap(props.person),
                proximity: cap(props.proximity)
              }
            }}
          >
            Edit
          </Link>
          <button
            className="negative-btn--high-contrast bold--md pos__btn"
            onClick={() =>
              props.controlDeletion("article", props.id, props.index)
            }
          >
            Delete
          </button>
        </div>
      )}
    </section>
  );
};

Article.propTypes = {
  controlDeletion: PropTypes.func,
  controlAddWord: PropTypes.func,
  disabledAddWordBTN: PropTypes.bool,
  index: PropTypes.number.isRequired
};

export default Article;
