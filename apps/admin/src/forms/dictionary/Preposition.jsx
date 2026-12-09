import React, { Component } from "react";
import { connect } from "react-redux";
import { prepositionUpdateTypeSelection } from "../../actions/forms/dictionaryActions";
import RadioInput from "../../components/RadioInput";

class Preposition extends Component {
  componentDidMount() {
    document.getElementById("prepositionInfo").focus();
  }

  render() {
    return (
      <React.Fragment>
        <h2 id="prepositionInfo" className="bold--lg mb-50" tabIndex="-1">
          Preposition Info: Step 2 of 2
        </h2>
        <RadioInput
          controlChange={value =>
            this.props.prepositionUpdateTypeSelection(value)
          }
          inputType="radio"
          legend="Type:"
          name="modifierType"
          options={this.props.typeOptions}
          required={true}
          selectedOptions={this.props.typeSelection}
        />
      </React.Fragment>
    );
  }
}

const mapStateToProps = state => ({
  typeOptions: state.dictionaryForm.preposition.typeOptions,
  typeSelection: state.dictionaryForm.preposition.typeSelection
});

const mapDispatchToProps = dispatch => ({
  prepositionUpdateTypeSelection: value =>
    dispatch(prepositionUpdateTypeSelection(value))
});

export default connect(
  mapStateToProps,
  mapDispatchToProps
)(Preposition);
