import React, { Component } from "react";
import { connect } from "react-redux";
import { closeAlert } from "../../actions/components/alertActions";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";

class Alert extends Component {
  state = {
    success: {
      container: "alert--success",
      message: "alert__message--success"
    },
    warning: {
      container: "alert--warning",
      message: "alert__message--warning"
    },
    error: {
      container: "alert--error",
      message: "alert__message--error"
    }
  };

  componentDidUpdate(prevProps, prevState) {
    if (prevProps.message !== this.props.message) {
      document.getElementById("alertmsg").focus();
    }
  }

  render() {
    const { type, message, closeAlert } = this.props;

    return (
      <div id="alertmsg" aria-live="polite" role="status" tabIndex="-1">
        <p />
        {message && (
          <div className={`${this.state[type].container} bold--md`}>
            <div className={`alert__message ${this.state[type].message}`}>
              {type === "success" && "Success: "}
              {type === "warning" && "Warning: "}
              {type === "error" && "Error: "}
              {message}
            </div>
            <button
              aria-label="Close alert"
              className={`
                  alert__close
                  ${this.state[type].message}
                `}
              onClick={closeAlert}
            >
              <FontAwesomeIcon
                className={`
                ${this.state[type].message}
                bold--md
              `}
                icon="times"
              />
            </button>
          </div>
        )}
      </div>
    );
  }
}

const mapStateToProps = state => ({
  message: state.alert.message,
  type: state.alert.type
});

const mapDispatchToProps = dispatch => ({
  closeAlert: () => dispatch(closeAlert())
});

export default connect(
  mapStateToProps,
  mapDispatchToProps
)(Alert);
