import React, { Component } from "react";
import { connect } from "react-redux";
import { modifierUpdateTypeSelection } from "../../actions/forms/dictionaryActions";
import RadioInput from "../../components/RadioInput";

class Modifier extends Component {
  componentDidMount() {
    document.getElementById("modifierInfo").focus();
  }

  render() {
    return (
      <React.Fragment>
        <h2 id="modifierInfo" className="bold--lg mb-50" tabIndex="-1">
          Modifier Info: Step 2 of 2
        </h2>
        <RadioInput
          controlChange={value => this.props.modifierUpdateTypeSelection(value)}
          legend="Type: "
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
  typeOptions: state.dictionaryForm.modifier.typeOptions,
  typeSelection: state.dictionaryForm.modifier.typeSelection
});

const mapDispatchToProps = dispatch => ({
  modifierUpdateTypeSelection: value =>
    dispatch(modifierUpdateTypeSelection(value))
});

export default connect(
  mapStateToProps,
  mapDispatchToProps
)(Modifier);
