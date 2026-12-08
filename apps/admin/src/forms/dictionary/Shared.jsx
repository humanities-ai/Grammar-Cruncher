// REACT AND REDUX
import React, { Component } from "react";
import { connect } from "react-redux";
import axios from "axios";
import {
  sharedAddDefinitionLink,
  sharedDeleteLink,
  sharedUpdateDefinition,
  sharedUpdateLinkText,
  sharedUpdateLinkURL,
  sharedUpdatePOS,
  sharedUpdateSpelling,
  updateWordLookup
} from "../../actions/forms/dictionaryActions";
// COMPONENTS
import RadioInput from "../../components/RadioInput";
import SingleInput from "../../components/SingleInput";
import Textarea from "../../components/Textarea";

const RULE_ENGINE_URL = process.env.REACT_APP_RULE_ENGINE_URL || "http://localhost:8000";

class Shared extends Component {
  componentDidMount() {
    document.getElementById("wordEntry").focus();
  }

  handleLookUp = async event => {
    event.preventDefault();
    const spelling = this.props.spelling.trim();
    if (!spelling) return;
    this.props.updateWordLookup({ loading: true, tokens: null, paradigm: null, error: null });
    try {
      const [infoResult, paradigmResult] = await Promise.allSettled([
        axios.get(`${RULE_ENGINE_URL}/word-info?spelling=${encodeURIComponent(spelling)}`),
        axios.get(`${RULE_ENGINE_URL}/paradigm?spelling=${encodeURIComponent(spelling)}`),
      ]);
      if (infoResult.status === "rejected") throw new Error();
      const paradigm = paradigmResult.status === "fulfilled" ? paradigmResult.value.data : null;
      this.props.updateWordLookup({
        loading: false,
        tokens: infoResult.value.data.tokens,
        paradigm,
        error: null,
      });
    } catch (e) {
      this.props.updateWordLookup({ loading: false, tokens: null, paradigm: null, error: "Rule Engine unavailable — start the server and try again." });
    }
  };

  handleAddLink = event => {
    event.preventDefault();

    // check if array is empty
    if (
      !Array.isArray(this.props.definitionLinks) ||
      !this.props.definitionLinks.length
    ) {
      return this.props.sharedAddDefinitionLink({
        text: "",
        url: ""
      });

      // ensure link text and link url for exisiting items are not empty
    } else {
      let fail;

      this.props.definitionLinks.map(link => {
        if (link.text === "" || link.url === "") {
          fail = true;
        }
        return null;
      });

      if (!fail) {
        return this.props.sharedAddDefinitionLink({
          text: "",
          url: ""
        });
      }
    }
    return;
  };

  render() {
    return (
      <React.Fragment>
        <h2 id="wordEntry" className="bold--lg mb-50" tabIndex="-1">
          Word Entry: Step 1 of 2
        </h2>
        <div className="inset mb-50">

          <SingleInput
            content={this.props.spelling}
            controlChange={event =>
              this.props.sharedUpdateSpelling(event.target.value)
            }
            inputType="text"
            label="Word:"
            lang="de"
            maxLength="120"
            name="spelling"
            required={true}
          />

          <button
            className="secondary-btn bold--md mb-25"
            onClick={this.handleLookUp}
            disabled={!this.props.spelling.trim() || this.props.wordLookup.loading}
          >
            {this.props.wordLookup.loading ? "Analyzing…" : "Look Up"}
          </button>

          {this.props.wordLookup.error && (
            <p className="bold--sm color-red-50 mb-25">{this.props.wordLookup.error}</p>
          )}

          {this.props.wordLookup.tokens && (
            <div className="card shadow--small block mb-25">
              <p className="bold--md mb-15">spaCy Analysis</p>
              {this.props.wordLookup.tokens.map((tok, i) => (
                <div key={i} style={{ marginBottom: "1rem" }}>
                  <p className="bold--sm" style={{ marginBottom: "0.25rem" }}>
                    {tok.text} — {tok.pos}
                    {tok.lemma && tok.lemma !== tok.text ? ` (lemma: ${tok.lemma})` : ""}
                  </p>
                  {Object.entries(tok.features).map(([k, v]) => (
                    <span key={k} style={{ fontSize: "1.2rem", marginRight: "1rem", color: "#666" }}>
                      {k}: {v}
                    </span>
                  ))}
                </div>
              ))}
              <p style={{ fontSize: "1.2rem", color: "#666", marginTop: "0.5rem" }}>
                Part of speech pre-selected based on analysis. Override below if needed.
              </p>
            </div>
          )}

          <Textarea
            content={this.props.definition}
            controlChange={event =>
              this.props.sharedUpdateDefinition(event.target.value)
            }
            label="Information:"
            name="information"
            required={false}
            resize={false}
            rows={5}
          />

        </div>

        <RadioInput
          controlChange={value => this.props.sharedUpdatePOS(value)}
          inputType="radio"
          legend="Part of Speech:"
          name="pos"
          options={this.props.POSOptions}
          required={true}
          selectedOptions={this.props.POSSelection}
        />


        <fieldset className="inset">
          <legend className="legend--alt bold--md">Definition Links</legend>
          {this.props.definitionLinks.map((link, index) => (
            <div className="block card shadow--small" key={index}>
              <fieldset key={index}>
                <legend className="mb-25 bold--md">{`Link ${index +
                  1}`}</legend>
                <div className="grid block--mobile">
                  <div className="col-6--desktop col-12--tablet">
                    <SingleInput
                      classNames="full-width mb-25--mobile"
                      content={link.text}
                      controlChange={event =>
                        this.props.sharedUpdateLinkText({
                          index: index,
                          text: event.target.value
                        })
                      }
                      inputType="text"
                      label="Link Text:"
                      maxLength="120"
                      name="linkText"
                      required={true}
                    />
                  </div>
                  <div className="col-6--desktop col-12--tablet">
                    <SingleInput
                      classNames="full-width"
                      content={link.url}
                      controlChange={event =>
                        this.props.sharedUpdateLinkURL({
                          index: index,
                          url: event.target.value
                        })
                      }
                      inputType="text"
                      label="URL:"    
                      name="url" 
                      required={true}
                    />
                  </div>
                </div>
                <button
                  type="button"
                  className="bold--md negative-btn--low-contrast mt-25 right"
                  onClick={() => this.props.sharedDeleteLink(index)}
                >
                  Delete
                </button>
              </fieldset>
            </div>
          ))}
          <button
            className="secondary-btn mt-25 bold--md"
            onClick={event => this.handleAddLink(event)}
          >
            Add Link
          </button>
        </fieldset>
      </React.Fragment>
    );
  }
}

const mapStateToProps = state => ({
  spelling: state.dictionaryForm.shared.spelling,
  spellingAlt: state.dictionaryForm.shared,
  POSOptions: state.dictionaryForm.shared.POSOptions,
  POSSelection: state.dictionaryForm.shared.POSSelection,
  definition: state.dictionaryForm.shared.definition,
  definitionLinks: state.dictionaryForm.shared.definitionLinks,
  wordLookup: state.dictionaryForm.shared.wordLookup
});

const mapDispatchToProps = dispatch => ({
  sharedAddDefinitionLink: value => dispatch(sharedAddDefinitionLink(value)),
  sharedDeleteLink: value => dispatch(sharedDeleteLink(value)),
  sharedUpdateDefinition: value => dispatch(sharedUpdateDefinition(value)),
  sharedUpdateLinkText: value => dispatch(sharedUpdateLinkText(value)),
  sharedUpdateLinkURL: value => dispatch(sharedUpdateLinkURL(value)),
  sharedUpdatePOS: value => dispatch(sharedUpdatePOS(value)),
  sharedUpdateSpelling: value => dispatch(sharedUpdateSpelling(value)),
  updateWordLookup: value => dispatch(updateWordLookup(value))
});

export default connect(
  mapStateToProps,
  mapDispatchToProps
)(Shared);
