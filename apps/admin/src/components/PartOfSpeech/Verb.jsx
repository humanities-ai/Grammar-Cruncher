// REACT AND ROUTER
import React, { Component } from "react";
import { Link } from "react-router-dom";
import uuid from "uuid";
import { urlValidator } from "../../utils/httpUtils";
import DataList from "../DataList";
import PropTypes from "prop-types";

class Verb extends Component {
  state = {
    tenseToggle: "present"
  };

  render() {
    const noLinks = this.props.link
      .map(item => {
        if (item.text === "" && item.url === "") return false;
        return undefined;
      })
      .includes(false);

    const mobile = window.matchMedia("(max-width: 450px)").matches;

    const mobileTenseButtons = mobile && (
      <div className="mb-25">
        <button
          aria-pressed={this.state.tenseToggle === "present"}
          className={
            this.state.tenseToggle === "present"
              ? "secondary-btn--selected mr-15 mt-15 bold--md"
              : "secondary-btn mr-15 mt-15 bold--md"
          }
          onClick={() => this.setState({ tenseToggle: "present" })}
        >
          Present
        </button>
        <button
          aria-pressed={this.state.tenseToggle === "past"}
          className={
            this.state.tenseToggle === "past"
              ? "secondary-btn--selected mr-15 mt-15 bold--md"
              : "secondary-btn mr-15 mt-15 bold--md"
          }
          onClick={() => this.setState({ tenseToggle: "past" })}
        >
          Past
        </button>
        <button
          aria-pressed={this.state.tenseToggle === "perfect"}
          className={
            this.state.tenseToggle === "perfect"
              ? "secondary-btn--selected mt-15 bold--md"
              : "secondary-btn mt-15 bold--md"
          }
          onClick={() => this.setState({ tenseToggle: "perfect" })}
        >
          Perfect
        </button>
      </div>
    );

    const regTenseButtons = !mobile && (
      <div className="mb-25">
        <button
          aria-pressed={this.state.tenseToggle === "present"}
          className={
            this.state.tenseToggle === "present"
              ? "group-btn__left--selected bold--md"
              : "group-btn__left bold--md"
          }
          onClick={() => this.setState({ tenseToggle: "present" })}
        >
          Present
        </button>
        <button
          aria-pressed={this.state.tenseToggle === "past"}
          className={
            this.state.tenseToggle === "past"
              ? "group-btn__mid--selected bold--md"
              : "group-btn__mid bold--md"
          }
          onClick={() => this.setState({ tenseToggle: "past" })}
        >
          Past
        </button>
        <button
          aria-pressed={this.state.tenseToggle === "perfect"}
          className={
            this.state.tenseToggle === "perfect"
              ? "group-btn__right--selected bold--md"
              : "group-btn__right bold--md"
          }
          onClick={() => this.setState({ tenseToggle: "perfect" })}
        >
          Perfect
        </button>
      </div>
    );

    return (
      <section className="card block shadow--small mt-25">
        <h3 className="bold--lg">{`${this.props.index + 1}.`}</h3>
        <div className="pos__container mt-25">
          <div className="pos__container-item--grow mr-25 mb-50">
            <h4 className="bold--md">Definition:</h4>
            <p>{this.props.definition}</p>
            {!noLinks && (
              <React.Fragment>
                <h4 className="bold--md mt-25">Definition Link(s):</h4>
                <ul className="mt-5">
                  {this.props.link.map((item, index) => (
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
            <h4 className="bold--md">Auxiliary verb:</h4>
            <p>{Number(this.props.auxiliary) === 0 ? "No" : "Yes"}</p>
          </div>
          <div className="pos__container-item--grow">
            <h4 className="bold--md mb-5">Tense:</h4>
            {mobileTenseButtons}
            {regTenseButtons}
            {this.state.tenseToggle === "present" && (
              <div className="pos__container">
                <div className="pos__container-item--grow pos__mr-25">
                  <h5 className="bold--sm mt-25">Singular:</h5>
                  <DataList lang="de" list={this.props.present.singular} />
                </div>
                <div className="pos__container-item--grow">
                  <h5 className="bold--sm mt-25">Plural:</h5>
                  <DataList lang="de" list={this.props.present.plural} />
                </div>
              </div>
            )}

            {this.state.tenseToggle === "past" && (
              <div className="pos__container">
                <div className="pos__container-item--grow pos__mr-25">
                  <h5 className="bold--sm mt-25">Singular:</h5>
                  <DataList
                    lang="de"
                    list={this.props["simple past"].singular}
                  />
                </div>
                <div className="pos__container-item--grow">
                  <h5 className="bold--sm mt-25">Plural:</h5>
                  <DataList lang="de" list={this.props["simple past"].plural} />
                </div>
              </div>
            )}

            {this.state.tenseToggle === "perfect" && (
              <div className="mt-50">
                <DataList
                  lang="de"
                  list={{
                    participle: this.props.perfect.spelling,
                    helper: this.props.helper
                  }}
                />
              </div>
            )}
          </div>
        </div>
        {this.props.controlAddWord && (
          <div className="mt-50 pos__container--right">
            <button
              disabled={this.props.disabledAddWordBTN}
              className={`
                ${
                  this.props.disabledAddWordBTN
                    ? "disabled-btn"
                    : "primary-btn bold--md"
                }
              `}
              onClick={() =>
                this.props.controlAddWord(
                  "verb",
                  this.props.id,
                  this.props.spelling
                )
              }
            >
              Add Word
            </button>
          </div>
        )}
        {this.props.controlDeletion && (
          <div className="mt-50 pos__container--right">
            <Link
              className="secondary-btn bold--md pos__btn mr-25"
              to={{
                pathname: `/admin/dictionary/edit/${encodeURIComponent(
                  this.props.spelling
                )}`,
                state: {
                  id: this.props.id,
                  spelling: this.props.spelling,
                  definition: this.props.definition,
                  pos: "Verb",
                  links: !noLinks && this.props.link,
                  auxiliary: Number(this.props.auxiliary),
                  present: this.props.present,
                  simplePast: this.props["simple past"],
                  perfectSpelling: this.props.perfect.spelling,
                  helper: this.props.helper
                }
              }}
            >
              Edit
            </Link>
            <button
              className="negative-btn--high-contrast bold--md pos__btn"
              onClick={() =>
                this.props.controlDeletion(
                  "verb",
                  this.props.id,
                  this.props.index
                )
              }
            >
              Delete
            </button>
          </div>
        )}
      </section>
    );
  }
}

Verb.propTypes = {
  controlDeletion: PropTypes.func,
  controlAddWord: PropTypes.func,
  disabledAddWordBTN: PropTypes.bool,
  index: PropTypes.number.isRequired
};

export default Verb;
