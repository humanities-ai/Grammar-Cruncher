// REACT AND ROUTER
import React from "react";
import uuid from "uuid";
import { urlValidator } from "../../utils/httpUtils";
import DataList from "../DataList";
import PropTypes from "prop-types";

const Verb = props => {
  const noLinks = props.link
    .map(item => {
      if (item.text === "" && item.url === "") return false;
      return undefined;
    })
    .includes(false);

  return (
    <section className="card block shadow--small mt-25">
      <h3 className="bold--lg">{`${props.index + 1}.`}</h3>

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
              <th
                className="datalist__header bold--md pl-25 pr-25 datalist__header--last"
                scope="row"
              >
                Auxiliary verb:
              </th>
              <td className="datalist__item pl-25 pr-25 datalist__item--last">
                {Number(props.auxiliary) === 0 ? "No" : "Yes"}
              </td>
            </tr>
          </tbody>
        </table>

        <div className="mb-50">
          <h4 className="bold--lg mb-5">Present Tense:</h4>
          <h5>Singular</h5>
          <DataList lang="de" list={props.present.singular} type="drag" />
          <h5 className="mt-25">Plural</h5>
          <DataList lang="de" list={props.present.plural} type="drag" />
        </div>

        <div className="mb-50">
          <h4 className="bold--lg mb-5">Past Tense:</h4>
          <h5>Singular</h5>
          <DataList
            lang="de"
            list={props["simple past"].singular}
            type="drag"
          />
          <h5 className="mt-25">Plural</h5>
          <DataList lang="de" list={props["simple past"].plural} type="drag" />
        </div>

        <div className="mb-50">
          <h4 className="bold--lg mb-5">Perfect Tense:</h4>
          <DataList
            lang="de"
            list={{
              participle: props.perfect.spelling,
              helper: props.helper
            }}
            type="drag"
          />
        </div>
      </div>
    </section>
  );
};

Verb.propTypes = {
  index: PropTypes.number.isRequired
};

export default Verb;
