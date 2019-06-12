// REACT AND REDUX
import React, { Component } from "react";
import { connect } from "react-redux";
import {
  sharedAddDefinitionLink,
  sharedDeleteLink,
  sharedUpdateDefinition,
  sharedUpdateLinkText,
  sharedUpdateLinkURL,
  sharedUpdatePOS,
  sharedUpdateSpelling
} from "../../actions/forms/dictionaryActions";
// COMPONENTS
import RadioInput from "../../components/RadioInput";
import SingleInput from "../../components/SingleInput";
import Textarea from "../../components/Textarea";

class Shared extends Component {
  componentDidMount() {
    document.getElementById("wordEntry").focus();
  }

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
        <p id="wordEntry" className="bold--lg mb-50" tabIndex="-1">
          Word Entry: Step 1 of 2
        </p>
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
  definitionLinks: state.dictionaryForm.shared.definitionLinks
});

const mapDispatchToProps = dispatch => ({
  sharedAddDefinitionLink: value => dispatch(sharedAddDefinitionLink(value)),
  sharedDeleteLink: value => dispatch(sharedDeleteLink(value)),
  sharedUpdateDefinition: value => dispatch(sharedUpdateDefinition(value)),
  sharedUpdateLinkText: value => dispatch(sharedUpdateLinkText(value)),
  sharedUpdateLinkURL: value => dispatch(sharedUpdateLinkURL(value)),
  sharedUpdatePOS: value => dispatch(sharedUpdatePOS(value)),
  sharedUpdateSpelling: value => dispatch(sharedUpdateSpelling(value))
});

export default connect(
  mapStateToProps,
  mapDispatchToProps
)(Shared);
